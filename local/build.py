#!/usr/bin/env python3
"""Build the installable Jeem application.zip."""

from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
OUTPUT = DIST / "Jeem.zip"


def application_files():
    yield ROOT / "index.html", "index.html"
    yield ROOT / "manifest.webmanifest", "manifest.webmanifest"
    for folder in ("css", "js", "icons", "vendor"):
        for path in sorted((ROOT / folder).rglob("*")):
            if path.is_file() and path.name != ".DS_Store":
                yield path, path.relative_to(ROOT).as_posix()
    for name in ("README.md", "LICENSE", "THIRD_PARTY_NOTICES.md"):
        path = ROOT / name
        if path.is_file():
            yield path, name


def main() -> int:
    DIST.mkdir(parents=True, exist_ok=True)
    if OUTPUT.exists():
        OUTPUT.unlink()
    with zipfile.ZipFile(OUTPUT, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path, name in application_files():
            archive.write(path, name)
    print(f"Wrote {OUTPUT} ({OUTPUT.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
