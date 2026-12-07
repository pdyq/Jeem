#!/usr/bin/env python3
"""Generate the embedded public CMS fixture used by the in-app signer."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "server"))
import sign  # noqa: E402

TARGET = ROOT / "js" / "signature-fixture.js"

def main() -> int:
    payload = (
        "/* Generated from server/sign.py. Public CMS test fixture, not a key. */\n"
        "window.JEEM_SIGNATURE_RSA_B64 = "
        + repr(sign.EMBEDDED_RSA_B64)
        + ";\n"
        "window.JEEM_SIGNATURE_SF_B64 = "
        + repr(sign.EMBEDDED_SF_B64)
        + ";\n"
    )
    TARGET.write_text(payload, encoding="utf-8")
    print(f"Wrote {TARGET} ({TARGET.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
