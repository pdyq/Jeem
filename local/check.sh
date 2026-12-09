#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(dirname "$here")"
cd "$root"
for file in js/*.js; do
    node --check "$file"
done
node tests/test-sign.js
node tests/test-local-server.js
node tests/test-device-storage.js
node tests/test-lan-install.js
python3 -m py_compile local/sign.py tools/generate_icons.py tools/generate_signature_js.py
