"""Exercise the two-port handover with disposable containers and no external requests."""
import json
from pathlib import Path
import sys
import tempfile
from unittest.mock import patch
from uuid import uuid4

import vm


def check(image):
    prefix = "signpen-test-" + uuid4().hex[:10]
    vm.LIVE, vm.PREVIOUS, vm.STAGE = [prefix + x for x in ("-live", "-old", "-stage")]
    vm.STATE = Path(tmp) / "state"
    vm.LIVE_MOUNTS = ()  # Never read production secrets in CI.
    original = vm.docker("image", "inspect", "-f", "{{.Id}}", image)
    route = vm.probe
    def local(host, public=False):
        return route(3100 if host in (vm.MEETLY, vm.SIGNPEN) else host)
    try:
        old = vm.launch(vm.LIVE, 3100, "a"*40, original)
        assert vm.ready(3100)
        vm.launch(vm.STAGE, 3101, "b"*40, original)
        assert vm.ready(3101)
        vm.cleanup_stage()
        with patch.object(vm, "probe", side_effect=local):
            vm.switch("b"*40, old, original)
        assert vm.identity(vm.LIVE) != old and vm.identity(vm.PREVIOUS) == old
        vm.deploy(rollback=True)
        assert vm.identity(vm.LIVE) == old and vm.probe(3100)
        with patch.object(vm, "probe", side_effect=lambda host: host != vm.SIGNPEN and local(host)):
            try:
                vm.switch("c"*40, old, original)
            except RuntimeError as error:
                assert "Post-deploy" in str(error)
            else:
                raise AssertionError("Failed route accepted")
        assert vm.identity(vm.LIVE) == old and vm.probe(3100)
        assert json.loads(vm.STATE.read_text()) == {"failed": "c"*40}
        vm.save({"pending": "d"*40, "previous": old})
        vm.docker("stop", old)
        vm.docker("rename", old, vm.PREVIOUS)
        vm.deploy()
        assert vm.identity(vm.LIVE) == old and vm.probe(3100)
        print("OK stage, promotion, rollback, failed route, interruption")
    finally:
        for name in (vm.STAGE, vm.LIVE, vm.PREVIOUS):
            cid = vm.identity(name)
            if cid:
                vm.docker("rm", "-f", cid)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        check(sys.argv[1])
