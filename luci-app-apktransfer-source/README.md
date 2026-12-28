# luci-app-apktransfer

A LuCI page for uploading, listing, removing, and installing OpenWrt APK files.
It is intended as an APK-era counterpart to the older IPK upload page.

## Behavior

- Opens the local file picker directly and uploads the selected APK to `/tmp/upload` using the authenticated LuCI upload endpoint.
- Allows downloading staged APK files back to the browser.
- Lists APK files and their mode, modification time, and size.
- Removes an uploaded APK after confirmation.
- Installs a selected APK after confirmation by running `apk add --allow-untrusted`.
- Rejects path separators and non-APK filenames in the privileged helper.

The install action runs as root and can execute package installation scripts.
Install only packages from a source you trust. Kernel modules must match the
running kernel exactly. After uploading, click **刷新列表** before installing.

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
