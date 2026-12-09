# Jeem

<img src="icons/logo.png" width="128" height="128" alt="Jeem logo">

Jeem is a KaiOS 3 package sideloader for portrait QVGA phones. It installs an
application ZIP kept on the phone, or one staged on a relay it can reach, by
talking to the phone's `AppsManager` service directly. It does not invoke `appscmd`,
Sideload, or Flipfull.

The hosted installer and staging page is **[jeem.pdyq.fyi](https://jeem.pdyq.fyi)**.

> **Ethical disclosure:** Jeem is completely vibe-coded with AI assistance.
> Review the source, behavior, and third-party licensing before relying on it
> for production use.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/phone.png" width="240" alt="Phone tab with local ZIP packages" /><br /><sub>Phone</sub></td>
    <td align="center"><img src="docs/screenshots/remote.png" width="240" alt="Remote tab with an install source and code" /><br /><sub>Remote</sub></td>
    <td align="center"><img src="docs/screenshots/picker.png" width="240" alt="Choose ZIP list" /><br /><sub>Choose ZIP</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/settings.png" width="240" alt="Settings with light theme and purple accent" /><br /><sub>Settings</sub></td>
    <td align="center"><img src="docs/screenshots/settings-dark.png" width="240" alt="Settings with dark theme and pink accent" /><br /><sub>Dark theme</sub></td>
    <td align="center"><img src="docs/screenshots/accent-picker.png" width="240" alt="Accent color picker" /><br /><sub>Accent color</sub></td>
  </tr>
</table>

## Features

- Two install paths: from a ZIP on the phone, or through a relay — the hosted
  one at [jeem.pdyq.fyi](https://jeem.pdyq.fyi) or your own.
- **Phone** tab: automatically scans the phone's `sdcard` DeviceStorage volumes
  for `.zip` files, lists them in a full-screen picker, validates the root
  `manifest.webmanifest`, applies the test signature fixture when needed, and
  serves the package from a short-lived loopback HTTP server.
- **Remote** tab: choose where installs come from — `jeem.pdyq.fyi` or a
  custom server you set in Settings — then look up a four-digit code and install
  the package through AppsManager, over whatever network reaches that server.
- **Info** tab: checks AppsManager, the loopback server, and the ZIP/signing
  tools, and opens Settings.
- Settings screen with a **Custom server** address, light and dark themes, and
  nine accent colors: red, orange, yellow, green, aqua, blue, purple, pink, and
  monochrome. Theme changes preview immediately; accent changes open a swatch
  picker, and Save persists both. The custom address is saved as soon as you
  finish editing it.
- Native QVGA layout for 240x320 KaiOS 3.x devices, with a focus model driven
  by softkeys and the D-pad.

## Install Jeem from the website

<img src="docs/screenshots/relay.png" width="720" alt="Jeem relay staging page with a staged package and four-digit code">

1. Open **[jeem.pdyq.fyi](https://jeem.pdyq.fyi)** in the KaiOS browser.
2. Select **Install Jeem**.
3. If the browser exposes `navigator.mozApps.installPackage`, accept the install
   prompt and wait for AppsManager to finish.
4. If the page instead shows **Finish installation**, select **Open System Page**,
   then type these commands in the System page's address bar, in order:

   ```text
   javascript:document.createElement('script')
   javascript:document.write(name)
   ```

   The second command starts the JScalated loader staged by the page. Return to
   Jeem when it finishes.

Keep the phone online during installation. The hosted installer downloads the
test-signed build from the [latest GitHub release](https://github.com/pdyq/Jeem/releases/latest);
the GitHub release also publishes an unsigned `Jeem.zip` for people who sign
packages themselves. The System-page path requires a KaiOS 3.x build affected by
the JScalated vulnerability, and the firmware must accept the test signature.
The relay can also be run locally; see [`server/README.md`](server/README.md).

## Install a package

### From a relay

1. Stage the ZIP on a relay. The hosted site needs its staging token; a relay
   you run yourself accepts uploads from your own network.
2. Note the four-digit **code**.
3. On the phone, open **Jeem** and go to the **Remote** tab.
4. **Remote install from** defaults to `jeem.pdyq.fyi`. Choose **Custom** to use
   your own relay, then set its address in **Settings → Custom server**.
5. Enter the code and press **Install**.

Codes last ten minutes by default and staged packages are never written to disk
by the relay. The relay applies the same test signature fixture as the app.

A hosted relay or any relay behind a tunnel works from any network. A relay you
run on a laptop is only reachable from the same network unless you expose it
yourself.

### From the phone

1. Copy an application ZIP to a volume the phone exposes as `sdcard` (internal
   storage or an SD card, depending on firmware).
2. Open **Jeem**. The **Phone** tab is the default and scans storage
   automatically.
3. Press **Open** to see the full-screen ZIP list and choose a package, or press
   **Install** after a package is selected.
4. Jeem reads and validates the root manifest, rebuilds the ZIP with
   `META-INF/manifest.mf`, `zigbert.sf`, and `zigbert.rsa` if it is unsigned,
   starts a loopback HTTP server on `127.0.0.1:8765` (or the next available
   port), and calls AppsManager's `installPackage`.

The scanner uses `device-storage:sdcard`. If a ZIP on internal storage is
missing from the list, move it to a volume the firmware exposes as `sdcard`, or
use the Remote flow. The app must remain open while the package downloads.
The local server is stopped when you leave Jeem, when an install fails, or after
a short grace period following success. The initial in-app limit is 32 MiB of
uncompressed contents; larger packages should use the Remote flow.

The loopback server uses the legacy `navigator.mozTCPSocket.listen` API. Some
firmware builds do not expose it or do not grant `tcp-socket`; the **Info** tab
checks the API and loopback server automatically. This API creates a
`TCPServerSocket`, which may bind all interfaces, not only loopback. The update
path is stable for a given app so AppsManager can associate updates, but it is
not a security boundary. Stop the server when finished.

## Requirements

- KaiOS 3.x, portrait QVGA (240x320), `webapps-manage` and `tcp-socket`
  permissions.
- Python 3.10 or newer for the build/sign scripts and relay.
- Node.js is only needed for the JavaScript tests.
- A relay you host yourself must be reachable from the phone; a relay behind a
  tunnel is not limited to the same network.

## Build and check

```sh
git clone --recurse-submodules https://github.com/pdyq/Jeem.git
cd Jeem
./local/check.sh
./local/build.sh
```

`local/build.sh` writes `dist/Jeem.zip`. To apply the test signature fixture:

```sh
./local/sign.sh
```

That writes `dist/Jeem-signature-fixture.zip`.

## Controls

| Screen | Left softkey | OK / Center | Right softkey | Back |
| --- | --- | --- | --- | --- |
| Phone | - | Open ZIP list | Install | - |
| Choose ZIP | Back | Select | Rescan | Phone |
| Remote | Clear | Select | Install | - |
| Remote source | Back | Select | - | Remote |
| Info | - | Check | Settings | - |
| Settings | Back | Select | Save | cancel |
| Settings editing | Back | Done | Clear | - |
| Accent color | Back | Select | - | close picker |

Left/Right switch the Remote, Phone, and Info tabs. Up/Down move in lists. In the
Remote tab, OK opens the install-source picker on the first row and edits the
code on the second. Custom server addresses are edited in Settings; Enter or
Done finishes editing.

## Structure

- `css/` — app shell, lists, progress, dialogs, and the Settings screen.
- `js/` — classic IIFE modules loaded in dependency order by `index.html`:
  - `js/theme.js` — theme/accent persistence, applied before app boot.
  - `js/ui.js` — focus manager, softkeys, toast, and dialog.
  - `js/settings.js` — Settings navigation, custom server, accent picker,
    save, and cancel.
  - `js/zip-manifest.js` — ZIP reading and manifest validation.
  - `js/sign-zip.js` — in-app test signature fixture.
  - `js/update-manifest.js` — update manifest construction.
  - `js/errors.js` — user-facing error translations.
  - `js/apps-manager.js` — AppsManager service client.
  - `js/local-server.js` — loopback HTTP server.
  - `js/local-install.js` — phone-local validation, signing, serving, and install.
  - `js/lan-install.js` — server resolution, relay lookup, and remote install.
  - `js/device-storage.js` — DeviceStorage ZIP discovery.
  - `js/app.js` — app orchestration, screen switching, and key routing.
- `icons/` — generated KaiOS launcher assets.
- `tools/` — icon and signature-fixture generators.
- `vendor/` — `pdyq-kaios-ui` and `fflate`.
- `local/` — build and signing scripts.
- `server/` — the relay and website, a pinned submodule of
  [`pdyq/jeem-server`](https://github.com/pdyq/jeem-server).
- `tests/` — JavaScript tests for signing, serving, and storage discovery.
- `docs/screenshots/` — README preview images.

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

The hosted site's fallback loader is adapted from
[JScalated](https://github.com/Garbagebuild/JScalated). It is carried in
`window.name`, requires the System page, and still depends on the firmware
accepting the test signature.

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
server-address resolution, and DeviceStorage ZIP discovery through both KaiOS
async and legacy cursors.
The relay has its own tests in `server/tests`.

Device validation is still required for `mozTCPSocket.listen` and loopback
download by AppsManager. The signed fixture has been accepted when installing
Jeem itself on the test phone.

## Credits and license

- Sideloading approach and local signing/hosting reference:
  [`kai-sideload`](https://github.com/Samenal-sys/kai-sideload).
- System-page loader and AppsManager install flow on the website:
  [`JScalated`](https://github.com/Garbagebuild/JScalated) (MIT, Copyright 2026
  Samuel Erwin).
- UI kit: [`pdyq-kaios-ui`](https://github.com/pdyq/pdyq-kaios-ui) (MIT).
- ZIP library: [fflate](https://github.com/101arrowz/fflate) 0.8.2 (MIT).
- The signature fixture is public CMS metadata, not a private key; see the
  warning above.
- See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for third-party terms.
- App source: [`LICENSE`](LICENSE) (MIT).
