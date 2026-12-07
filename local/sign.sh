#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(dirname "$here")"
"$here/build.sh"
rm -f "$root/dist/Jeem-signature-fixture.zip"
python3 "$here/sign.py" "$root/dist/Jeem.zip" --output "$root/dist/Jeem-signature-fixture.zip"
