# Foxy Clipboard Sync

Import `clipboard-sync.js` from Foxy's **Plugins** settings, then open **Clipboard → Sync provider** and select **剪贴板同步（JS）**.

The JS provider runs as a Foxy managed background task. Configure profiles in the plugin settings; when you save a new endpoint, Foxy asks you to approve its host. The selected provider receives non-sensitive local clipboard entries and can publish remote text or media into Foxy's clipboard history.

The JS plugin offers 20 stable profile slots. Select a profile in its settings, enable it, then choose a backend; only that profile's settings are shown, and backend-specific fields appear when needed. The JS adapters implement text and media transfer for SyncClipboard, OneClip, ClipCascade, and KDE Connect. KDE Connect uses Foxy's generic LAN socket and TLS primitives; its discovery packets, device handshake, pairing, clipboard packets, and file transfer are implemented in JavaScript. Use **KDE Connect 设备与配对** from the plugin apps to choose devices and approve incoming pair requests; outgoing pairing still needs approval on the remote device.

Selecting **AIDL** continues to use the existing external plugin and preserves its settings and authorization.

The plugin registers `foxy.clipboardSync` callbacks, clipboard/media permissions, `endpointSettings` for user-configured endpoint approvals, and `names` / `labels` maps for English, Simplified Chinese, and Traditional Chinese. The full host contract is documented in [Clipboard Sync Providers](../README.md#clipboard-sync-providers); the Chinese quick reference is in [剪贴板同步提供者](../CAPABILITIES.zh-CN.md).

Foxy's native implementation is protocol-neutral: it hosts the JS task and supplies clipboard, bounded HTTP/WebSocket, generic LAN/TLS sockets, credential, storage, crypto, media, and scheduling APIs. Backend identifiers and wire formats are defined in this JS plugin.
