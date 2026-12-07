"""
Export KaiOS launcher icons from the hand-authored logo master.

The master artwork lives in icons/logo.png at 1024x1024 with a transparent
background. This script downsamples it to the launcher sizes with Pillow and
writes the 1024x1024 store icon from the same source.

Usage:

    python3 tools/generate_icons.py

Outputs icons/icon-56.png, icons/icon-112.png, and icons/icon-1024.png.
Only Pillow is required.
"""

from pathlib import Path

from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
MASTER_FILENAME = "logo.png"

EXPORT_TARGETS: dict[str, int] = {
    "icon-56.png": 56,
    "icon-112.png": 112,
    "icon-1024.png": 1024,
}


def generate_icons(output_dir: Path = ROOT_DIR / "icons") -> None:
    """Downsample the master logo into the launcher and store PNGs."""
    master_path = output_dir / MASTER_FILENAME
    if not master_path.is_file():
        raise SystemExit(f"Missing master logo: {master_path}")

    with Image.open(master_path) as master:
        master = master.convert("RGBA")
        if master.width != master.height:
            raise SystemExit(
                f"Master logo must be square, got {master.width}x{master.height}"
            )

        for filename, target_size in EXPORT_TARGETS.items():
            image = master.resize(
                (target_size, target_size), resample=Image.Resampling.LANCZOS
            )
            image.save(output_dir / filename, format="PNG", optimize=True)


if __name__ == "__main__":
    generate_icons()
