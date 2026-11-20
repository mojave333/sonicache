"""Downloads ffmpeg and deno into vendor/, where sonicache.spec picks them up.

    python scripts/fetch_vendor.py

Supports Windows (x64), Linux (x64), and macOS (arm64 / x64).
"""

from __future__ import annotations

import os
import platform
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "vendor"


def _urls() -> tuple[list[tuple[str, str, str]], str]:
    if sys.platform == "win32":
        return [
            ("ffmpeg", "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip", ""),
            ("deno", "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip", ""),
        ], ".exe"
    if sys.platform.startswith("linux"):
        return [
            ("ffmpeg", "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz", ""),
            ("deno", "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip", ""),
        ], ""
    if sys.platform == "darwin":
        arm = platform.machine().lower() in ("arm64", "aarch64")
        ff_arch, dn_arch = ("arm64", "aarch64") if arm else ("amd64", "x86_64")
        return [
            ("ffmpeg",
             f"https://ffmpeg.martin-riedl.de/redirect/latest/macos/{ff_arch}/release/ffmpeg.zip",
             f"https://github.com/mojave333/sonicache/releases/download/ffmpeg-macos/ffmpeg-macos-{ff_arch}.zip"),
            ("deno", f"https://github.com/denoland/deno/releases/latest/download/deno-{dn_arch}-apple-darwin.zip", ""),
        ], ""
    raise SystemExit(f"No builds of ffmpeg and deno are known for {sys.platform}")


def _download(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "sonicache"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp, dest.open("wb") as out:
                shutil.copyfileobj(resp, out)
            return
        except Exception:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def _fetch(name: str, url: str, mirror: str, ext: str, temp: Path) -> None:
    binary = f"{name}{ext}"
    target = VENDOR / binary
    if target.is_file() and (ext or os.access(target, os.X_OK)):
        print(f"{binary} is already there, skipping")
        return
    archive = temp / f"{name}-archive"
    print(f"Downloading {name} from {url}")
    try:
        _download(url, archive)
    except Exception:
        if not mirror:
            raise
        print(f"  it did not answer; downloading from {mirror}")
        url = mirror
        _download(url, archive)
    unpacked = temp / name
    if url.endswith(".tar.xz"):
        with tarfile.open(archive, "r:xz") as tf:
            tf.extractall(unpacked, filter="data")
    else:
        with zipfile.ZipFile(archive) as zf:
            zf.extractall(unpacked)
    found = next((p for p in unpacked.rglob(binary) if p.is_file()), None)
    if not found:
        raise SystemExit(f"{binary} not found in {url}")
    shutil.copy2(found, target)
    if not ext:
        target.chmod(target.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    print(f"  {target} -> {target.stat().st_size / (1024 * 1024):.1f} MB")


def main() -> None:
    VENDOR.mkdir(parents=True, exist_ok=True)
    tools, ext = _urls()
    with tempfile.TemporaryDirectory(prefix="sonicache-vendor-") as td:
        temp = Path(td)
        for name, url, mirror in tools:
            _fetch(name, url, mirror, ext, temp)
    if not ext:
        for cmd in ([str(VENDOR / "ffmpeg"), "-hide_banner", "-version"], [str(VENDOR / "deno"), "--version"]):
            out = subprocess.check_output(cmd, text=True).splitlines()
            if out:
                print(out[0])


if __name__ == "__main__":
    main()
