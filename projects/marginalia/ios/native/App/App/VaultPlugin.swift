import Foundation
import UIKit
import UniformTypeIdentifiers
import Capacitor

/// The Obsidian vault on iOS (IPAD.md §1): a folder the reader picks in the Files app,
/// typically their iCloud Obsidian vault, held through a security-scoped bookmark so it
/// survives relaunches. Publishing writes there through core's `Files` seam
/// (`vault:/…` locations, ios/src/worker/opfsFiles.ts). It is never faked by writing
/// somewhere the reader can't see.
///
/// Every path is relative to the picked folder and must stay inside it. Reads and
/// writes are coordinated (NSFileCoordinator), because the folder is usually in iCloud
/// Drive, where the system may be syncing the same file.
@objc(VaultPlugin)
public class VaultPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "VaultPlugin"
    public let jsName = "MarginaliaVault"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "current", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "exists", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    ]

    private let bookmarkKey = "marginalia.vault.bookmark"
    private var pickCall: CAPPluginCall?

    // MARK: The folder

    /// The picked folder, resolved from its bookmark (refreshed if iOS marks it stale).
    private func folder() -> URL? {
        guard let data = UserDefaults.standard.data(forKey: bookmarkKey) else { return nil }
        var stale = false
        guard let url = try? URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) else {
            return nil
        }
        if stale, url.startAccessingSecurityScopedResource() {
            defer { url.stopAccessingSecurityScopedResource() }
            if let fresh = try? url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil) {
                UserDefaults.standard.set(fresh, forKey: bookmarkKey)
            }
        }
        return url
    }

    @objc func current(_ call: CAPPluginCall) {
        if let url = folder() { call.resolve(["name": url.lastPathComponent]) } else { call.resolve(["name": NSNull()]) }
    }

    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            picker.allowsMultipleSelection = false
            self.pickCall = call
            self.bridge?.viewController?.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pickCall else { return }
        pickCall = nil
        guard let url = urls.first else {
            call.resolve(["name": NSNull()])
            return
        }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        do {
            let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
            UserDefaults.standard.set(data, forKey: bookmarkKey)
            call.resolve(["name": url.lastPathComponent])
        } catch {
            call.reject("Could not keep access to that folder: \(error.localizedDescription)")
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickCall?.resolve(["name": NSNull()])
        pickCall = nil
    }

    // MARK: Files under it

    /// Runs `body` with the target URL while the folder's access is held, on a
    /// background queue; rejects the call if there is no folder or the path escapes it.
    private func within(_ call: CAPPluginCall, _ body: @escaping (URL) throws -> Void) {
        guard let root = folder() else {
            call.reject("No vault folder is chosen. Choose one in Settings ▸ Desk.", "NO_VAULT")
            return
        }
        let relative = call.getString("path") ?? ""
        // The check is lexical, on the relative path's own components, never a comparison of
        // standardized URLs: `standardizedFileURL` strips a leading `/private` only when the
        // result exists on disk, so the existing folder became `/var/mobile/…` while a file not
        // yet written stayed `/private/var/mobile/…`, and every new note "escaped" (found on the
        // device 2026-12-10, local and iCloud folders alike). The Worker's `resolveWithin`
        // already refuses escapes; this is the second line.
        let components = relative.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        guard !relative.hasPrefix("/"), !components.contains(".."), !components.contains(".") else {
            call.reject("Path escapes the vault folder", "EINVAL")
            return
        }
        let target = components.reduce(root) { $0.appendingPathComponent($1) }
        DispatchQueue.global(qos: .userInitiated).async {
            let scoped = root.startAccessingSecurityScopedResource()
            defer { if scoped { root.stopAccessingSecurityScopedResource() } }
            do {
                try body(target)
            } catch let error as CocoaError where error.code == .fileReadNoSuchFile || error.code == .fileNoSuchFile {
                call.reject("ENOENT: no such file, '\(relative)'", "ENOENT")
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    private func coordinate(reading url: URL, _ body: (URL) throws -> Void) throws {
        var coordinationError: NSError?
        var bodyError: Error?
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordinationError) { url in
            do { try body(url) } catch { bodyError = error }
        }
        if let error = coordinationError ?? bodyError { throw error }
    }

    private func coordinate(writing url: URL, options: NSFileCoordinator.WritingOptions, _ body: (URL) throws -> Void) throws {
        var coordinationError: NSError?
        var bodyError: Error?
        NSFileCoordinator().coordinate(writingItemAt: url, options: options, error: &coordinationError) { url in
            do { try body(url) } catch { bodyError = error }
        }
        if let error = coordinationError ?? bodyError { throw error }
    }

    @objc func read(_ call: CAPPluginCall) {
        within(call) { url in
            try self.coordinate(reading: url) { url in
                let data = try Data(contentsOf: url)
                call.resolve(["data": data.base64EncodedString()])
            }
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let data = Data(base64Encoded: call.getString("data") ?? "") else {
            call.reject("data must be base64")
            return
        }
        within(call) { url in
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try self.coordinate(writing: url, options: .forReplacing) { url in
                try data.write(to: url, options: .atomic)
            }
            call.resolve()
        }
    }

    @objc func exists(_ call: CAPPluginCall) {
        within(call) { url in
            call.resolve(["exists": FileManager.default.fileExists(atPath: url.path)])
        }
    }

    @objc func list(_ call: CAPPluginCall) {
        within(call) { url in
            let names = try FileManager.default.contentsOfDirectory(atPath: url.path)
            call.resolve(["names": names])
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        within(call) { url in
            guard FileManager.default.fileExists(atPath: url.path) else {
                call.resolve()
                return
            }
            try self.coordinate(writing: url, options: .forDeleting) { url in
                try FileManager.default.removeItem(at: url)
            }
            call.resolve()
        }
    }
}
