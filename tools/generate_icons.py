#!/usr/bin/env python3
"""Generate the two QVGA launcher icons with the Python standard library."""

from pathlib import Path
import struct
import zlib

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "icons"
SIZE = 112
SCALE = 4
BG = (13, 92, 79, 255)
BG_DARK = (11, 72, 64, 255)
FG = (250, 247, 239, 255)
ACCENT = (240, 184, 76, 255)


def rounded_rect(x, y, w, h, r):
    return lambda px, py: (
        x + r <= px <= x + w - r and y <= py <= y + h
    ) or (
        x <= px <= x + w and y + r <= py <= y + h - r
    ) or any(
        (px - cx) ** 2 + (py - cy) ** 2 <= r * r
        for cx, cy in ((x + r, y + r), (x + w - r, y + r),
                       (x + r, y + h - r), (x + w - r, y + h - r))
    )


def main() -> int:
    ICONS.mkdir(parents=True, exist_ok=True)
    large = SIZE * SCALE
    card = rounded_rect(8 * SCALE, 8 * SCALE, 96 * SCALE, 96 * SCALE, 22 * SCALE)
    pixels = []
    for y in range(large):
        for x in range(large):
            if card(x, y):
                shade = (x + y) / (2 * large)
                color = tuple(int(BG[i] * (1 - shade) + BG_DARK[i] * shade) for i in range(3)) + (255,)
            else:
                color = (0, 0, 0, 0)
            pixels.append(color)
    # J stem and hook.
    j = rounded_rect(45 * SCALE, 27 * SCALE, 20 * SCALE, 48 * SCALE, 8 * SCALE)
    hook = rounded_rect(31 * SCALE, 61 * SCALE, 34 * SCALE, 20 * SCALE, 10 * SCALE)
    # Download arrow over the J.
    arrow = rounded_rect(51 * SCALE, 17 * SCALE, 8 * SCALE, 23 * SCALE, 3 * SCALE)
    head = lambda px, py: abs(px - 55 * SCALE) + abs(py - 47 * SCALE) <= 15 * SCALE
    for i, (x, y) in enumerate(((px, py) for py in range(large) for px in range(large))):
        if not pixels[i][3]:
            continue
        if j(x, y) or hook(x, y):
            pixels[i] = FG
        if arrow(x, y) or head(x, y):
            pixels[i] = ACCENT
    # Box-filter downsample to the requested size.
    for size, name in ((112, "icon-112.png"), (56, "icon-56.png")):
        factor = large // size
        rows = []
        for y in range(size):
            row = bytearray()
            for x in range(size):
                r = g = b = a = 0
                for dy in range(factor):
                    for dx in range(factor):
                        pr, pg, pb, pa = pixels[(y * factor + dy) * large + x * factor + dx]
                        r += pr * pa
                        g += pg * pa
                        b += pb * pa
                        a += pa
                if a:
                    row.extend((r // a, g // a, b // a, a // (factor * factor)))
                else:
                    row.extend((0, 0, 0, 0))
            rows.append(bytes(row))
        raw = b"".join(b"\x00" + row for row in rows)
        def chunk(kind, data):
            return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
        png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
        (ICONS / name).write_bytes(png)
        print(f"Wrote icons/{name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
