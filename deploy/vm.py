#!/usr/bin/env python3
"""SignPen's host-side updater. Only SignPen containers can be replaced."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import urllib.request

REPO = "JanooGwan/imagine-sign"
IMAGE = "ghcr.io/janoogwan/imagine-sign"
LIVE, PREVIOUS, STAGE = "inky-check", "signpen-previous", "signpen-stage"
MEETLY, SIGNPEN = "meetly.r-e.kr", "signpen.r-e.kr"
STATE = Path("/var/lib/signpen/state.json")
PROGRAM = Path("/usr/local/lib/signpen/vm.py")
LABEL = "ink.signpen.release"
CONFIG_DIR = Path("/etc/signpen/ai")
QUOTA_DIR = Path("/var/lib/signpen/quota")
LIVE_MOUNTS = ("--mount", f"type=bind,src={CONFIG_DIR},dst=/run/signpen,readonly",
               "--mount", f"type=bind,src={QUOTA_DIR},dst=/data")


def cmd(*args, timeout=20):
    return subprocess.check_output(args, text=True, timeout=timeout).strip()


def docker(*args):
    return cmd("docker", *args, timeout=150 if args[0] == "pull" else 25)


def api(path):
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}/{path}",
                                 headers={"User-Agent": "signpen-deploy", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=12) as res:
        return json.load(res)


def head():
    sha = api("branches/main")["commit"]["sha"]
    if not re.fullmatch("[a-f0-9]{40}", sha):
        raise ValueError("Invalid main SHA")
    return sha


def verified(run, sha):
    return bool(re.fullmatch("[a-f0-9]{40}", sha) and run["head_sha"] == sha
                and run["head_repository"]["full_name"].lower() == REPO.lower()
                and run["head_branch"] == "main" and run["event"] == "push"
                and run["path"] == ".github/workflows/ci.yml" and run["conclusion"] == "success")


def pressure(available, free):
    issues = []
    if available < 192:
        issues.append("low_memory")
    if free < 3072:
        issues.append("low_disk")
    return issues


def resources():
    available = next(int(line.split()[1]) for line in Path("/proc/meminfo").read_text().splitlines()
                     if line.startswith("MemAvailable:"))
    return pressure(available // 1024, shutil.disk_usage("/var/lib/docker").free // 1024**2)


def get(host, path, public):
    args = ["curl", "-q", "-fsS", "--max-time", "5", "--max-filesize", "1048576",
            "-w", "\n%{http_code}"]
    if not public:
        args.extend(["--noproxy", "*"])
    if isinstance(host, int):
        base = f"http://127.0.0.1:{host}"
    else:
        base = f"https://{host}"
        if not public:
            args.extend(["--resolve", f"{host}:443:127.0.0.1"])
    body, status = cmd(*args, base + path, timeout=7).rsplit("\n", 1)
    if status != "200":
        raise ValueError("Unexpected response")
    return body.strip()


def probe(host, public=False):
    try:
        data = get(host, "/health", public)
        if host in (MEETLY, 3000):
            return json.loads(data) == {"status": "ok"}
        if data != "ok":
            return False
        pages = [get(host, path, public) for path in ("/ko/", "/en/")]
        if not all('<div id="root">' in p and "<title>" in p for p in pages):
            return False
        for ext in ("js", "css"):
            asset = re.search(r'(?:src|href)="(/assets/[-\w.]+\.' + ext + r')"', pages[0])
            if not asset or asset[1] not in pages[1]:
                return False
            body = get(host, asset[1], public)
            if not body or body.startswith("<"):
                return False
        return True
    except (OSError, ValueError, subprocess.SubprocessError):
        return False


def monitor(public=False):
    issues = [] if public else resources()
    site = SIGNPEN
    if public and os.getenv("INKY_PUBLIC_URL"):
        match = re.fullmatch(r"https://([a-zA-Z0-9.-]+)/?", os.environ["INKY_PUBLIC_URL"])
        if not match:
            raise ValueError("Invalid INKY_PUBLIC_URL")
        site = match[1]
    for host in (MEETLY, site):
        if not probe(host, public):
            time.sleep(3)
            if not probe(host, public):
                issues.append(host)
    if not public:
        fmt = ("{{.State.Running}} {{.State.OOMKilled}} {{.HostConfig.RestartPolicy.Name}} "
               "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}")
        for name in ("meetly-prod-app-1", "meetly-prod-db-1", "signpen-caddy", LIVE):
            try:
                status = docker("inspect", "--type", "container", "-f", fmt, name)
                if name == LIVE and status == "true false unless-stopped starting":
                    # First Docker probe runs after 30s and has a 5s timeout.
                    time.sleep(36)
                    status = docker("inspect", "--type", "container", "-f", fmt, name)
                if status not in ("true false unless-stopped healthy", "true false unless-stopped none"):
                    issues.append(name)
            except subprocess.SubprocessError:
                issues.append(name)
    return issues


def swap_active():
    return len(Path("/proc/swaps").read_text().splitlines()) > 1


def zram():
    if swap_active() or list(Path("/sys/block").glob("zram*")):
        print("Existing swap or zram left unchanged")
        return
    cmd("modprobe", "zram", "num_devices=1")
    dev = cmd("zramctl", "--find", "--size", "256M")
    if not re.fullmatch(r"/dev/zram\d+", dev):
        raise RuntimeError("Unexpected zram device")
    cmd("mkswap", dev)
    cmd("swapon", "--priority", "100", dev)
    print("Enabled 256 MiB compressed swap")


def save(state):
    tmp = STATE.with_suffix(".tmp")
    with tmp.open("w") as file:
        json.dump(state, file)
        file.flush()
        os.fsync(file.fileno())
    tmp.replace(STATE)
    fd = os.open(STATE.parent, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def identity(name):
    return docker("ps", "-a", "--no-trunc", "-q", "--filter", f"name=^/{name}$")


def release(container):
    return docker("inspect", "--type", "container", "-f",
                  '{{index .Config.Labels "' + LABEL + '"}}', container)


def launch(name, port, sha, image):
    return docker("run", "-d", "--pull", "never", "--name", name,
                  *(LIVE_MOUNTS if name == LIVE else ()),
                  "--label", f"{LABEL}={sha}", "-p", f"127.0.0.1:{port}:8080",
                  "--restart", "unless-stopped" if name == LIVE else "no",
                  "--cpus", "0.25", "--memory", "64m", "--memory-swap", "64m",
                  "--pids-limit", "32", "--read-only", "--cap-drop", "ALL",
                  "--security-opt", "no-new-privileges:true",
                  "--tmpfs", "/tmp:size=8m,mode=1777,noexec,nosuid",
                  "--log-driver", "local", "--log-opt", "max-size=2m", "--log-opt", "max-file=2",
                  "--health-cmd", "wget -Y off -q -T 3 -O - http://127.0.0.1:8080/health | grep -qx ok",
                  "--health-interval", "30s", "--health-timeout", "5s", "--health-retries", "3", image)


def ready(port):
    for _ in range(8):
        if probe(port):
            return True
        time.sleep(1)
    return False


def restore(tx):
    old, sha = tx["previous"], tx.get("pending") or tx["deployed"]
    live = identity(LIVE)
    if not re.fullmatch("[a-f0-9]{64}", old) or old not in (live, identity(PREVIOUS)):
        raise RuntimeError("Previous SignPen container unavailable")
    if live and live != old:
        if release(live) != sha:
            raise RuntimeError("Unexpected replacement, leaving both containers alone")
        docker("rm", "-f", live)
    if live != old:
        docker("rename", old, LIVE)
    docker("start", old)
    if not ready(3100):
        raise RuntimeError("Check restored SignPen immediately")
    save({"failed": sha})
    print("RESTORED previous SignPen. Blocked release", sha, flush=True)


def switch(sha, old, image):
    tx = {"pending": sha, "previous": old}
    save(tx)
    try:
        docker("stop", "-t", "5", old)
        docker("rename", old, PREVIOUS)
        launch(LIVE, 3100, sha, image)
        if not ready(3100) or not probe(SIGNPEN) or not probe(MEETLY):
            raise RuntimeError("Post-deploy route check failed")
        save({"deployed": sha, "previous": old})
    except Exception:
        restore(tx)
        raise
    print("DEPLOYED", sha, flush=True)


def cleanup_stage():
    cid = identity(STAGE)
    if cid:
        if not re.fullmatch("[a-f0-9]{40}", release(cid)):
            raise RuntimeError("Unmanaged staging container")
        docker("rm", "-f", cid)


def retire(previous):
    # Never prune shared Docker storage. Only release the recorded SignPen tag.
    sha = release(previous)
    image = docker("inspect", "--type", "container", "-f", "{{.Image}}", previous)
    docker("rm", previous)  # A running container cannot be removed here.
    if re.fullmatch("[a-f0-9]{40}", sha):
        ref = f"{IMAGE}:{sha}"
        try:
            if docker("image", "inspect", "-f", "{{.Id}}", ref) == image:
                docker("image", "rm", ref)
        except subprocess.SubprocessError:
            print("Retained old image", sha)


def deploy(rollback=False):
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    if "pending" in state or rollback:
        if "previous" not in state:
            raise RuntimeError("No saved rollback container")
        restore(state)
        return
    issues = resources()
    if issues:
        print("DEFER", *issues)
        return
    cleanup_stage()
    sha = head()
    if state.get("failed") == sha:
        print("BLOCKED", sha)
        return
    old = identity(LIVE)
    if not old or docker("port", old, "8080/tcp") != "127.0.0.1:3100":
        raise RuntimeError("SignPen port mapping changed")
    if state.get("deployed") == sha and release(old) == sha:
        print("CURRENT", sha)
        return
    runs = api(f"actions/workflows/ci.yml/runs?branch=main&event=push&head_sha={sha}&per_page=1")
    if not runs["workflow_runs"] or not verified(runs["workflow_runs"][0], sha):
        print("WAIT for successful CI", sha)
        return
    if monitor() or cmd("systemctl", "show", "meetly-deploy.service", "-p", "ActiveState",
                        "--value") in ("activating", "active", "deactivating"):
        print("DEFER while services are busy or unhealthy")
        return
    ref = f"{IMAGE}:{sha}"
    docker("pull", ref)
    meta = docker("image", "inspect", "-f",
                  '{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}}', ref)
    if not re.fullmatch("sha256:[a-f0-9]{64} " + sha, meta):
        raise RuntimeError("GHCR revision mismatch")
    image = meta.split()[0]
    try:
        launch(STAGE, 3101, sha, image)
        if not ready(3101):
            raise RuntimeError("Stage failed, original still running")
    finally:
        cleanup_stage()
    if (head() != sha or identity(LIVE) != old or resources()
            or not probe(MEETLY) or not probe(SIGNPEN)):
        print("DEFER changed release or VM conditions")
        return
    previous = identity(PREVIOUS)
    if previous:
        if previous != state.get("previous"):
            raise RuntimeError("Unknown rollback container")
        retire(previous)
    switch(sha, old, image)


def units():
    for task, interval in (("monitor", "2min"), ("deploy", "5min"), ("zram", None)):
        target = "docker.service network-online.target" if interval else "swap.target"
        extra = "RemainAfterExit=yes\n\n[Install]\nWantedBy=multi-user.target" if not interval else ""
        yield f"signpen-{task}.service", f"""[Unit]
Description=SignPen {task}
After={target}

[Service]
Type=oneshot
UMask=0077
TimeoutStartSec=6min
ExecStart=/usr/bin/python3 -I {PROGRAM} {task}
{extra}
"""
        if interval:
            yield f"signpen-{task}.timer", f"""[Unit]
Description=Run SignPen {task} every {interval}

[Timer]
OnActiveSec=90s
OnUnitInactiveSec={interval}
AccuracySec=10s

[Install]
WantedBy=timers.target
"""


def prepare_storage():
    # Root-only parents isolate these UID-mapped directories from local users.
    # Mount the directory, so atomic editor replacements of .env are visible.
    for directory in (CONFIG_DIR, QUOTA_DIR):
        directory.parent.mkdir(mode=0o700, exist_ok=True)
        directory.mkdir(mode=0o700, exist_ok=True)
    os.chown(CONFIG_DIR, 0, 65532)
    CONFIG_DIR.chmod(0o750)
    settings = CONFIG_DIR / ".env"
    if not settings.exists():
        with settings.open("x") as file:
            file.write("AI_PROVIDER=openai\nOPENAI_API_KEY=\nGEMINI_API_KEY=\nANTHROPIC_API_KEY=\n")
    os.chown(settings, 0, 65532)
    settings.chmod(0o640)
    os.chown(QUOTA_DIR, 65532, 65532)
    QUOTA_DIR.chmod(0o700)


def install():
    if monitor():
        raise RuntimeError("Check 'monitor' before installing")
    if docker("port", LIVE, "8080/tcp") != "127.0.0.1:3100":
        raise RuntimeError("Unexpected SignPen container")
    prepare_storage()
    PROGRAM.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
    source = Path(__file__).read_bytes()
    tmp = PROGRAM.with_suffix(".new")
    tmp.write_bytes(source)
    tmp.replace(PROGRAM)
    for name, body in units():
        file = Path("/etc/systemd/system") / name
        if file.exists() and "Description=SignPen " not in file.read_text() and "Description=Run SignPen " not in file.read_text():
            raise RuntimeError(f"Refusing to overwrite {file}")
        file.write_text(body)
        file.chmod(0o644)
    cmd("systemctl", "daemon-reload")
    cmd("systemctl", "enable", "--now", "signpen-zram.service")
    cmd("systemctl", "enable", "--now", "signpen-monitor.timer", "signpen-deploy.timer")
    print("Installed. First timer check in about 90 seconds.")


def main(task):
    if task in ("public", "monitor"):
        issues = monitor(task == "public")
        if issues:
            sys.exit("ALERT " + " ".join(issues))
        print("OK Meetly and SignPen")
        return
    if os.geteuid() != 0:
        sys.exit("Run on the VM as root")
    if task == "zram":
        zram()
        return
    if task not in ("install", "deploy", "rollback"):
        sys.exit("Usage: vm.py install|deploy|rollback|monitor|public")
    os.umask(0o077)
    STATE.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with STATE.with_name("lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if task == "install":
            install()
        else:
            deploy(rollback=task == "rollback")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) == 2 else "")
