import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import vm


class Safety(unittest.TestCase):
    def test_only_published_main_push(self):
        sha = "a" * 40
        run = dict(head_sha=sha, head_branch="main", event="push", conclusion="success",
                   head_repository={"full_name": vm.REPO}, path=".github/workflows/ci.yml")
        self.assertTrue(vm.verified(run, sha))
        for key, bad in dict(head_sha="b"*40, event="pull_request", head_branch="dev",
                             conclusion="failure", head_repository={"full_name": "x/y"},
                             path="another.yml").items():
            self.assertFalse(vm.verified({**run, key: bad}, sha))
        self.assertFalse(vm.verified({**run, "head_sha": "bad"}, "bad"))

    def test_only_live_container_receives_server_private_mounts(self):
        with patch.object(vm, "docker") as run:
            vm.launch(vm.STAGE, 3101, "a"*40, "image")
            self.assertNotIn("--mount", run.call_args.args)
            vm.launch(vm.LIVE, 3100, "a"*40, "image")
            args = run.call_args.args
            self.assertIn("type=bind,src=/etc/signpen/ai,dst=/run/signpen,readonly", args)
            self.assertIn("type=bind,src=/var/lib/signpen/quota,dst=/data", args)
            self.assertNotIn("--env-file", args)

    def test_memory_and_disk_guard(self):
        self.assertEqual(vm.pressure(393, 22000), [])
        self.assertIn("low_memory", vm.pressure(100, 22000))
        self.assertIn("low_disk", vm.pressure(393, 1800))

    def test_monitor_uses_shared_proxy_and_fails_closed(self):
        with patch.object(vm, "resources", return_value=[]), patch.object(vm, "probe", return_value=True), \
             patch.object(vm, "docker", return_value="true false unless-stopped healthy") as d:
            self.assertEqual(vm.monitor(), [])
            self.assertEqual({c.args[-1] for c in d.call_args_list},
                             {"signpen-caddy", "inky-check", "meetly-prod-app-1", "meetly-prod-db-1"})
            d.return_value = "true false unless-stopped unhealthy"
            self.assertIn("inky-check", vm.monitor())

    def test_first_probe_rechecks_only_starting_signpen(self):
        base = "true false unless-stopped "
        for result in ("healthy", "unhealthy", "starting"):
            states = [base+"healthy", base+"healthy", base+"none", base+"starting", base+result]
            with patch.object(vm, "resources", return_value=[]), patch.object(vm, "probe", return_value=True), \
                 patch.object(vm, "docker", side_effect=states) as inspect, patch.object(vm.time, "sleep") as wait:
                self.assertEqual(vm.monitor(), [] if result == "healthy" else ["inky-check"])
                wait.assert_called_once()
                self.assertEqual(inspect.call_count, 5)

    def test_existing_swap_untouched(self):
        with patch.object(vm, "swap_active", return_value=True), patch.object(vm, "cmd") as c:
            vm.zram()
            c.assert_not_called()

    def test_interrupted_transaction_restores_before_network(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(vm, "STATE", Path(tmp)/"state"), \
             patch.object(vm, "restore") as restore, patch.object(vm, "head") as head:
            tx = {"pending": "a"*40, "previous": "b"*64}
            vm.save(tx)
            vm.deploy()
            restore.assert_called_once_with(tx)
            head.assert_not_called()

    def test_zram_uses_only_newly_allocated_device(self):
        with patch.object(vm, "swap_active", return_value=False), patch.object(Path, "glob", return_value=[]), \
             patch.object(vm, "cmd", side_effect=["", "/dev/zram0", "", ""]) as c:
            vm.zram()
            self.assertEqual(c.call_args_list[-1].args, ("swapon", "--priority", "100", "/dev/zram0"))
        with patch.object(vm, "swap_active", return_value=False), patch.object(Path, "glob", return_value=[]), \
             patch.object(vm, "cmd", side_effect=["", "/dev/sda"]) as c:
            with self.assertRaises(RuntimeError):
                vm.zram()
            self.assertEqual(c.call_count, 2)

    def test_failing_stage_never_switches(self):
        sha = "a"*40
        with tempfile.TemporaryDirectory() as tmp, patch.object(vm, "STATE", Path(tmp)/"state"), \
             patch.object(vm, "head", return_value=sha), patch.object(vm, "api", return_value={"workflow_runs":[{}]}), \
             patch.object(vm, "verified", return_value=True), patch.object(vm, "identity", return_value="b"*64), \
             patch.object(vm, "resources", return_value=[]), patch.object(vm, "monitor", return_value=[]), \
             patch.object(vm, "cmd", return_value="inactive"), patch.object(vm, "cleanup_stage") as cleanup, \
             patch.object(vm, "ready", return_value=False), patch.object(vm, "switch") as switch, \
             patch.object(vm, "docker", side_effect=["127.0.0.1:3100", "", "sha256:"+"a"*64+" "+sha, "cid"]):
            with self.assertRaisesRegex(RuntimeError, "Stage failed"):
                vm.deploy()
            self.assertFalse(vm.STATE.exists())
            self.assertEqual(cleanup.call_count, 2)
            switch.assert_not_called()

    def test_reject_foreign_replacement(self):
        with patch.object(vm, "identity", side_effect=lambda name: "a"*64 if name == vm.LIVE else "b"*64), \
             patch.object(vm, "docker", return_value="foreign") as d:
            with self.assertRaises(RuntimeError):
                vm.restore({"pending": "a"*40, "previous": "b"*64})
            self.assertTrue(all(c.args[0] == "inspect" for c in d.call_args_list))

    def test_bad_public_health_restores_previous(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(vm, "STATE", Path(tmp)/"state"), \
             patch.object(vm, "docker"), patch.object(vm, "ready", return_value=False), \
             patch.object(vm, "restore") as restore:
            with self.assertRaises(RuntimeError):
                vm.switch("a"*40, "b"*64, "sha256:"+"c"*64)
            tx = json.loads(vm.STATE.read_text())
            self.assertEqual(tx["previous"], "b"*64)
            restore.assert_called_once_with(tx)

    def test_no_change_on_low_memory_or_failed_release(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(vm, "STATE", Path(tmp)/"state"), \
             patch.object(vm, "head", return_value="a"*40), patch.object(vm, "docker") as docker, \
             patch.object(vm, "resources", return_value=["low_memory"]), patch.object(vm, "api") as api:
            vm.deploy()
            vm.save({"failed": "a"*40})
            with patch.object(vm, "resources", return_value=[]), patch.object(vm, "cleanup_stage"):
                vm.deploy()
            docker.assert_not_called()
            api.assert_not_called()


if __name__ == "__main__":
    unittest.main()
