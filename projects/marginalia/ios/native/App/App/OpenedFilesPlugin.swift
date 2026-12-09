import Foundation
import UniformTypeIdentifiers
import Capacitor

/// Books handed to the app from outside it: "Open in Marginalia" from the Files app,
/// or Marginalia chosen in another app's share sheet (Info.plist declares EPUB and PDF
/// as document types, copied rather than opened in place). Each file is copied into
/// the app's temporary directory, where the page can fetch it through Capacitor's
/// file URL and import it through the same upload the Desk's import button uses.
///
/// Importing from inside the app needs nothing native: the Desk's `<input type=file>`
/// already presents the Files picker in `WKWebView`.
@objc(OpenedFilesPlugin)
public class OpenedFilesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OpenedFilesPlugin"
    public let jsName = "MarginaliaOpenedFiles"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "takePending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
    ]

    private var pending: [[String: String]] = []
    private let lock = NSLock()

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(opened(_:)), name: .capacitorOpenURL, object: nil)
        // A cold launch by "Open in…" delivers the URL before this plugin exists.
        if let url = ApplicationDelegateProxy.shared.lastURL { accept(url) }
    }

    @objc private func opened(_ notification: Notification) {
        guard let payload = notification.object as? [String: Any], let url = payload["url"] as? URL else { return }
        accept(url)
    }

    private func accept(_ url: URL) {
        guard url.isFileURL else { return }
        let ext = url.pathExtension.lowercased()
        guard ext == "epub" || ext == "pdf" else { return }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("opened", isDirectory: true)
        let target = dir.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try FileManager.default.copyItem(at: url, to: target)
        } catch {
            CAPLog.print("⚡️  [marginalia] could not take opened file \(url.lastPathComponent): \(error)")
            return
        }
        // The system's Inbox copy is ours to remove once copied.
        if url.path.contains("/Inbox/") { try? FileManager.default.removeItem(at: url) }
        let entry = ["path": target.path, "name": url.lastPathComponent]
        lock.lock()
        pending.append(entry)
        lock.unlock()
        notifyListeners("opened", data: entry)
    }

    /// Everything opened so far and not yet taken, including what arrived before the page loaded.
    @objc func takePending(_ call: CAPPluginCall) {
        lock.lock()
        let files = pending
        pending.removeAll()
        lock.unlock()
        call.resolve(["files": files])
    }

    /// The page has imported (or given up on) a copied file.
    @objc func discard(_ call: CAPPluginCall) {
        if let path = call.getString("path"), path.hasPrefix(FileManager.default.temporaryDirectory.path) {
            try? FileManager.default.removeItem(atPath: path)
        }
        call.resolve()
    }
}
