"""Check that the published site shows exactly what is on this PC.

    python tools/check_live.py

It compares every file in public/ with what https://ayoleyi-dev.github.io/suprema-platform/
serves right now, and explains any difference: changes not committed, commits not pushed,
GitHub still publishing, or a file that differs. It also checks the site can be reached.
Exit code 0 means the live site matches this PC.
"""
from __future__ import annotations

import hashlib
import json
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SITE = "https://ayoleyi-dev.github.io/suprema-platform/"
ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
UA = {"User-Agent": "suprema-site-check/1.0", "Cache-Control": "no-cache"}
TEXT = {".html", ".js", ".css", ".json", ".svg", ".txt", ".md", ".xml", ".webmanifest"}

try:
    sys.stdout.reconfigure(encoding="utf-8")
except AttributeError:
    pass


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout.strip()


def fetch(path: str) -> tuple[int, bytes]:
    url = SITE + urllib.parse.quote(path) + ("&" if "?" in path else "?") + f"nocache={time.time_ns()}"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""
    except Exception as e:  # network trouble: report it rather than crash
        return 0, str(e).encode()


def main() -> int:
    print(f"Checking {SITE}\n")

    # 1. Can the site be reached at all?
    host = urllib.parse.urlparse(SITE).hostname
    try:
        addrs = sorted({a[4][0] for a in socket.getaddrinfo(host, 443)})
        print(f"[ok] {host} resolves to {', '.join(addrs[:4])}{' …' if len(addrs) > 4 else ''}")
    except socket.gaierror as e:
        print(f"[!!] {host} does not resolve from this PC ({e}). Check the internet connection.")
        return 1
    t = time.time()
    status, body = fetch("")
    if status != 200:
        print(f"[!!] The site answered {status or 'nothing'}: {body[:120]!r}")
        return 1
    print(f"[ok] The site answers over HTTPS in {time.time() - t:.1f}s")

    # 2. Which version is live, and which is on this PC?
    git("fetch", "-q")
    head = git("rev-parse", "--short=7", "HEAD")
    dirty = [l[3:] for l in git("status", "--porcelain", "--", "public").splitlines() if l.strip()]
    ahead = git("rev-list", "--count", "@{u}..HEAD") or "0"
    st, vb = fetch("version.json")
    live = json.loads(vb).get("build", "") if st == 200 else ""
    built = json.loads(vb).get("built_at", "") if st == 200 else ""
    print(f"[..] This PC: version {head}{' + uncommitted changes' if dirty else ''}")
    print(f"[..] Live site: version {live or 'unknown (deployed before version stamps)'}{f', published {built}' if built else ''}\n")

    # 3. Compare every published file, byte for byte.
    files = [Path(p) for p in git("ls-files", "--", "public").splitlines()]
    files += [p.relative_to(ROOT) for p in PUBLIC.rglob("*") if p.is_file() and p.relative_to(ROOT).as_posix() in dirty]
    files = sorted({f for f in files if (ROOT / f).is_file()})

    def compare(rel: Path) -> tuple[str, str]:
        web = rel.relative_to("public").as_posix()
        local = (ROOT / rel).read_bytes()
        code, remote = fetch(web)
        if code != 200:
            return web, f"missing on the live site (HTTP {code or 'error'})"
        if web == "index.html" and live:
            remote = remote.replace(live.encode(), b"__BUILD__")
            if built:
                remote = remote.replace(built.encode(), b"__BUILT__")
        if rel.suffix.lower() in TEXT:  # git on Windows may store CRLF locally; browsers don't care
            local, remote = local.replace(b"\r\n", b"\n"), remote.replace(b"\r\n", b"\n")
        if hashlib.sha256(local).digest() != hashlib.sha256(remote).digest():
            return web, "different on the live site"
        return web, ""

    with ThreadPoolExecutor(max_workers=16) as pool:
        results = list(pool.map(compare, files))
    diffs = [(f, why) for f, why in results if why]
    print(f"Compared {len(results)} files: {len(results) - len(diffs)} identical, {len(diffs)} different.")
    for f, why in diffs[:25]:
        print(f"   - {f}: {why}")
    if len(diffs) > 25:
        print(f"   … and {len(diffs) - 25} more")

    # 4. Verdict and what to do.
    print()
    if not diffs and (not live or live == head) and not dirty and ahead == "0":
        print("RESULT: the live site matches this PC exactly.")
        print("Phones that opened it in the last 10 minutes may still hold the old page; the site shows")
        print("them a 'newer version available' notice, or they can pull down to refresh.")
        return 0
    print("RESULT: the live site does NOT match this PC yet.")
    if dirty:
        print(f" * {len(dirty)} file(s) in public/ changed on this PC but not committed. Commit and push them.")
    if ahead != "0":
        print(f" * {ahead} commit(s) not pushed yet. Run: git push")
    if live and live != head and ahead == "0" and not dirty:
        print(f" * GitHub is still publishing your latest push (live {live}, yours {head}). Wait 1-2 minutes and run this again.")
    if diffs and not dirty and ahead == "0" and live == head:
        print(" * Files differ although the versions match: GitHub's cache may be catching up. Run this again in a few minutes.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
