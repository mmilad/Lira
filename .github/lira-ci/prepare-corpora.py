"""Fetch only the exact pinned source/license/metadata bytes; never execute them."""

import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.request

LOCK_SHA = "f3f42357538a355000994353da8a7bb5ac0236bb0bb11a8525a243ae4cd04eaf"
HISTORICAL = "bd9672b33d1e61225b8c4c94ff8612338e51ed93"
MANIFESTS = (
    ("typescript-slices.json", "frozen", "522a5b409c4eb2891214b088e980e0dac05fb3360d2a4d9752bf850b48baa9aa"),
    ("typescript-closed-real.json", "date-fns", "559f281d7a440d08cee22eda2b0ef07d47715f32c6faa215c78c6fef2245f09b"),
    ("typescript-closed-type-fest.json", "type-fest", "7f4a9df22de4de21bb0d1e2173e0d7cf2f073ae2f2e7ef50285e182a97931b2f"),
)
MAX_BYTES = 1024 * 1024


def require_digest(data, expected):
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Pinned file SHA-256 differs; review CI inventory changes first")


def fetch(item):
    slice_, pin, output = item
    url = f"https://raw.githubusercontent.com/{slice_['repository']}/{slice_['commit']}/{pin['path']}"
    # Retry only temporary upstream capacity errors, never invalid content.
    for delay in (2, 5, None):
        try:
            with urllib.request.urlopen(url, timeout=60) as response:
                data = response.read(MAX_BYTES + 1)
            break
        except urllib.error.HTTPError as error:
            if error.code != 503 or delay is None:
                raise
            error.close()
            print(f"HTTP 503 for {slice_['id']}/{pin['path']}; retrying in {delay}s", flush=True)
            time.sleep(delay)
    if len(data) > MAX_BYTES or ("bytes" in pin and len(data) != pin["bytes"]):
        raise ValueError("Wrong pinned byte count: " + pin["path"])
    git_blob = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
    if git_blob != pin["gitBlob"]:
        raise ValueError("Wrong pinned Git blob: " + pin["path"])
    if "sha256" in pin:
        require_digest(data, pin["sha256"])
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("xb") as file:
        file.write(data)
    print(f"Verified {slice_['id']}/{pin['path']}", flush=True)


def main(root, dest):
    require_digest((root / "package-lock.json").read_bytes(), LOCK_SHA)
    old_lock = subprocess.check_output(
        ["git", "show", f"{HISTORICAL}:package-lock.json"], cwd=root
    )
    require_digest(old_lock, LOCK_SHA)
    items = []
    for name, folder, digest in MANIFESTS:
        raw = (root / "test" / "frozen" / name).read_bytes()
        require_digest(raw, digest)
        for slice_ in json.loads(raw)["slices"]:
            target = dest / folder
            if folder == "frozen":
                target = target / slice_["id"] / slice_["commit"]
            for pin in [
                slice_[key] for key in ("license", "alternativeLicense", "metadata") if key in slice_
            ] + slice_["files"]:
                path = Path(pin["path"])
                if path.is_absolute() or ".." in path.parts:
                    raise ValueError("Unsafe corpus path")
                items.append((slice_, pin, target / path))
    if len(items) != 26:
        raise ValueError("Unexpected corpus inventory")
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(fetch, items))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: prepare-corpora.py <candidate> <fresh-destination>")
    main(Path(sys.argv[1]).resolve(strict=True), Path(sys.argv[2]).resolve(strict=True))
