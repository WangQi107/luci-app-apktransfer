include $(TOPDIR)/rules.mk

LUCI_TITLE:=LuCI APK Transfer
LUCI_DESCRIPTION:=Upload, list, remove and install local APK packages from LuCI
LUCI_DEPENDS:=+luci-base +cgi-io +rpcd-mod-file
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk
