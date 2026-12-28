# luci-app-apktransfer

A LuCI page for uploading, listing, removing, and installing OpenWrt APK files.
It is intended as an APK-era counterpart to the older IPK upload page.

## Behavior

- Opens the local file picker directly and uploads the selected APK to `/tmp/upload` using the authenticated LuCI upload endpoint.
- Shows upload progress and status inline in the upload card, then refreshes the page after a successful upload.
- Lists APK files and their mode, modification time, and size using LuCI's file RPC.
- Removes an uploaded APK after confirmation.
- Installs a selected APK after confirmation by running `apk add --allow-untrusted` and displays the command result inline.
- Offers an unchecked-by-default `--force-non-repository` option and a field for additional `apk add` arguments.
- Rejects path separators and non-APK filenames in the privileged helper.

The install action runs as root and can execute package installation scripts.
Install only packages from a source you trust. Kernel modules must match the
running kernel exactly. The filename filter accepts `.apk` in any letter case
and allows `~` in package filenames.

## Build

Use the OpenWrt 25.12.5 SDK for `armsr/armv8`. In the SDK directory, fetch the
feeds, copy this directory to `package/luci-app-apktransfer`, then run:

```sh
./scripts/feeds update -a
./scripts/feeds install -a
chmod 0755 package/luci-app-apktransfer/root/usr/libexec/apktransfer
make package/luci-app-apktransfer/compile V=s
```

The resulting package is architecture independent (`all`) and is written under
`bin/packages/aarch64_generic/luci/`.
