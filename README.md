# Jeem

Jeem is a KaiOS 3 package sideloader for QVGA phones. It uses the phone's
`AppsManager` service directly and does not invoke `appscmd`, Sideload, or
Flipfull.

There are two install paths:

- **From computer:** the Jeem relay at `jeem.pdyq.fyi` (source in the
  `server/` submodule) accepts a ZIP and returns a four-digit code. The phone
  looks up the code and passes the update manifest URL to AppsManager.
- **From this phone:** Jeem reads a local ZIP, validates its manifest, applies a
  signature *test fixture* when needed, and serves the package from a short-lived
  loopback HTTP server so AppsManager can download it.

## Requirements

- KaiOS 3.x, portrait QVGA (240x320), `webapps-manage` and `tcp-socket`
  permissions.
- Python 3.10 or newer on the computer for the build/sign scripts and relay.
- Node.js is only needed for the JavaScript tests.
- The phone and computer must reach each other over the same network.

## Build and check

```sh
cd Jeem
git submodule update --init   # fetch the relay in server/
./local/check.sh
./local/build.sh
```

`local/build.sh` writes `dist/Jeem.zip`. The installable vhost can serve that
ZIP directly, or apply the test fixture first:

```sh
./local/sign.sh
```

That creates `dist/Jeem-signature-fixture.zip`.

## Computer flow

The relay lives in the `server/` submodule
([`pdyq/jeem-server`](https://github.com/pdyq/jeem-server)) and runs on port `8002`:

```sh
cd server
./run.sh
```

Open `http://127.0.0.1:8002/` on the computer. The page:

1. Detects KaiOS. On a KaiOS browser it offers the Jeem app install path.
2. On desktop, accepts an `application.zip` and stages it.
3. Shows the phone-facing LAN address, port, and four-digit code.

Enter that address and code on Jeem's **Remote** tab. The phone and server must
be on the same Wi-Fi network. Codes last ten minutes by default.

The relay also exposes the staging HTTP API for the phone:

| Route | Purpose |
| --- | --- |
| `GET /api/config` | LAN/public addresses, limits, release info |
| `POST /api/stage` | Raw ZIP body; returns code and phone URLs |
| `GET /api/apps/<code>` | Resolve an unexpired code |
| `GET /apps/<namespace>/update.webmanifest` | Staged update manifest |
| `GET /apps/<namespace>/application.zip` | Staged package |
| `GET /jeem/update.webmanifest` | Jeem release manifest for KaiOS install |

See `server/README.md` for tunnel setup and deployment details. The public site
is intended to sit behind a Cloudflare Tunnel for `jeem.pdyq.fyi` pointing at
`http://127.0.0.1:8002`. The relay is separate from `local/`; `local/` is only
for building and signing the app.

## Phone flow

Open the **Phone** tab and wait for Jeem to scan the phone's `sdcard`
DeviceStorage volumes. Press **Open** on the package row to choose a ZIP from the
full-screen list. Press the left softkey (**Files**) to use the system file picker
as a fallback on firmware whose file manager returns files to web apps. Wait for
the manifest to be read, then press **Install**. Jeem:

1. Reads and validates the root `manifest.webmanifest`.
2. Rebuilds the ZIP with `META-INF/manifest.mf`, `zigbert.sf`, and `zigbert.rsa`
   if it is unsigned.
3. Starts a loopback HTTP server on `127.0.0.1:8765` (or the next available
   port) and serves the package at a stable update URL.
4. Calls AppsManager's `installPackage` with the update URL.

The scanner uses `device-storage:sdcard`, which can cover both internal storage
and SD cards depending on the firmware. If a ZIP on internal storage is missing
from the list, move it to a volume the firmware exposes as `sdcard` or use the
computer flow. The app must remain open while the package downloads. The local
server is stopped when you leave Jeem, when an install fails, or after a short
grace period following success. The initial in-app limit is 32 MiB of
uncompressed contents; larger packages should use the computer flow.

The loopback server uses the legacy `navigator.mozTCPSocket.listen` API. Some
firmware builds do not expose it or do not grant `tcp-socket`; the **Info** tab
checks the API and loopback server automatically. This API
creates a `TCPServerSocket`, which may bind all interfaces, not only loopback.
The update path is stable for a given app so AppsManager can associate updates,
but it is not a security boundary. Stop the server when finished.

## Signature fixture warning

`local/sign.py` copies a public CMS container from a locally tested Store
proof, rebuilds the manifest and signing file, and patches the CMS digest. The
relay uses the same fixture. It does **not** own the private key and does not
produce an authentic KaiOS signature. Acceptance depends on the target firmware
and verifier; test on the device. The JavaScript port in `js/sign-zip.js` uses
the same embedded public fixture. Packages that need the fixture are labeled
**Test signed**; this is not a trusted signature.

## AppsManager notes

`js/apps-manager.js` mirrors the public KaiOS 3 website helper: it loads
`shared/core.js`, `shared/session.js`, and `apps/service.js` from
`http://127.0.0.1/api/v1/`, obtains a token from
`navigator.b2g.externalapi.getToken()`, opens a session, and calls
`AppsManager.installPackage`. Some firmware builds accept a string URL and
others accept a `URL` object; the helper retries only on a proven argument-type
error. An `AppsServiceError` value is shown by its service code rather than an
undefined `.message`.

## Permissions

`manifest.webmanifest` declares a **privileged** app and requests:

- `webapps-manage` for AppsManager.
- `tcp-socket` for the phone-local server.
- `external-api` for the AppsManager token bridge.
- `systemXHR` for legacy network access.
- `device-storage:sdcard` with `access: readonly` for the in-app ZIP scanner.

DeviceStorage permissions require `readonly`/`readwrite`, not `read`, and the
manifest must not declare a plain `web` app when requesting this permission.
There is no `device-storage:apps` request.

## Tests

```sh
./local/check.sh
```

The JavaScript tests validate the SHA-1 fixture, manifest parsing, ZIP signing,
idempotent already-signed handling, stable update paths, loopback HTTP serving,
and DeviceStorage ZIP discovery through both KaiOS async and legacy cursors.
The relay has its own tests in `server/tests`.

Device validation is still required for `mozTCPSocket.listen` and loopback
download by AppsManager. The signed fixture has been accepted when installing
Jeem itself on the test phone.
