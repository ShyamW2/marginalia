import SwiftUI
import WebKit
import Capacitor

// M50 spike (IPAD.md I1). Everything native the probes need lives in this one file, which
// is already in the App target, so the throwaway project needs no pbxproj surgery.

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SpikeBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// MARK: - Page-load log (probe 4)

/// Every main-frame page load, from every origin (the probes page *and* the real app served
/// from the Mac), lands here. Capacitor answers a WebContent-process kill with
/// `webView.reload()` (WebViewDelegationHandler.swift), so a load whose navigation type is
/// `reload` that the operator did not ask for is a memory kill: the thing probe 4 must not see.
final class LoadLog: NSObject, WKScriptMessageHandler {
    static let shared = LoadLog()
    private let key = "spike.loads"

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard var entry = message.body as? [String: Any] else { return }
        entry["at"] = ISO8601DateFormatter().string(from: Date())
        var all = UserDefaults.standard.array(forKey: key) ?? []
        all.append(entry)
        UserDefaults.standard.set(Array(all.suffix(500)), forKey: key)
        CAPLog.print("⚡️  [spike] page load: \(entry)")
    }

    func entries() -> [Any] { UserDefaults.standard.array(forKey: key) ?? [] }
    func clear() { UserDefaults.standard.removeObject(forKey: key) }
}

/// Injected into every main-frame document. On pages that are not the probes page it also
/// draws a small badge with a way back, since the real app has no link to the spike.
private let loadScript = """
(function () {
  var nav = (performance.getEntriesByType('navigation')[0] || {}).type || 'unknown';
  try { window.webkit.messageHandlers.spikeLoads.postMessage({ url: location.href, type: nav }); } catch (e) {}
  if (location.protocol === 'capacitor:') return;
  var b = document.createElement('a');
  b.href = 'capacitor://localhost/';
  b.textContent = 'spike · load: ' + nav + ' · ← probes';
  b.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483647;font:12px -apple-system;' +
    'padding:4px 8px;border-radius:6px;background:rgba(0,0,0,.65);color:#fff;text-decoration:none;';
  document.documentElement.appendChild(b);
})();
"""

class SpikeBridgeViewController: CAPBridgeViewController {
    // Not webViewConfiguration(for:): Capacitor replaces the configuration's
    // userContentController with its own afterwards (CAPBridgeViewController.swift, "webConfig.
    // userContentController = delegationHandler.contentController"), which silently drops
    // anything added there. capacitorDidLoad runs after that swap and before the first load.
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SpikeNativePlugin())
        guard let ucc = webView?.configuration.userContentController else { return }
        ucc.add(LoadLog.shared, name: "spikeLoads")
        ucc.addUserScript(WKUserScript(source: loadScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        // Simulator convenience: `SIMCTL_CHILD_SPIKE_AUTORUN=durability,bench,render xcrun simctl launch …`
        if let autorun = ProcessInfo.processInfo.environment["SPIKE_AUTORUN"] {
            let escaped = autorun.replacingOccurrences(of: "'", with: "")
            ucc.addUserScript(WKUserScript(source: "window.__SPIKE_AUTORUN__ = '\(escaped)';",
                                           injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
    }
}

// MARK: - Native helpers: disk, ballast (probe 1's storage pressure), memory, load log

@objc(SpikeNativePlugin)
public class SpikeNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SpikeNativePlugin"
    public let jsName = "SpikeNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fillBallast", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "releaseBallast", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "loads", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearLoads", returnType: CAPPluginReturnPromise),
    ]

    private var ballastDir: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("ballast")
    }

    private func disk() -> [String: Any] {
        let home = URL(fileURLWithPath: NSHomeDirectory())
        let keys: Set<URLResourceKey> = [.volumeAvailableCapacityKey, .volumeAvailableCapacityForImportantUsageKey,
                                         .volumeAvailableCapacityForOpportunisticUsageKey, .volumeTotalCapacityKey]
        let v = try? home.resourceValues(forKeys: keys)
        return [
            "freeBytes": v?.volumeAvailableCapacity ?? -1,
            "importantBytes": v?.volumeAvailableCapacityForImportantUsage ?? -1,
            "opportunisticBytes": v?.volumeAvailableCapacityForOpportunisticUsage ?? -1,
            "totalBytes": v?.volumeTotalCapacity ?? -1,
        ]
    }

    private func ballastBytes() -> Int {
        let files = (try? FileManager.default.contentsOfDirectory(at: ballastDir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files.reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }

    private func memory() -> [String: Any] {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
        let kr = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
            }
        }
        // App process only. The WebContent process (where the page's memory actually lives)
        // is a separate process: read it in Safari Web Inspector or Instruments (RUNBOOK.md).
        return [
            "appFootprintBytes": kr == KERN_SUCCESS ? Int(info.phys_footprint) : -1,
            "appAvailableBytes": os_proc_available_memory(),
        ]
    }

    @objc func info(_ call: CAPPluginCall) {
        let device = UIDevice.current
        call.resolve([
            "disk": disk(),
            "memory": memory(),
            "ballastBytes": ballastBytes(),
            "device": ["model": device.model, "system": "\(device.systemName) \(device.systemVersion)",
                       "physicalMemoryBytes": ProcessInfo.processInfo.physicalMemory],
        ])
    }

    /// Writes 64 MB files of incompressible bytes into Documents/ballast until the volume's
    /// real free space drops to `leaveMB`. That is device-wide storage pressure, which is what
    /// makes iOS purge (an origin-quota fill inside OPFS would only test WebKit's quota).
    @objc func fillBallast(_ call: CAPPluginCall) {
        let leave = Int64(call.getInt("leaveMB") ?? 500) * 1_048_576
        let dir = ballastDir
        DispatchQueue.global(qos: .userInitiated).async {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let chunk = 64 * 1_048_576
            var bytes = [UInt8](repeating: 0, count: chunk)
            _ = SecRandomCopyBytes(kSecRandomDefault, chunk, &bytes)
            let data = Data(bytes)
            // The disk() values are a mix of Int and Int64 (important/opportunistic are Int64), so
            // `as? Int` silently yields nil for those. Read through NSNumber.
            func diskBytes(_ key: String) -> Int64 { (self.disk()[key] as? NSNumber)?.int64Value ?? -1 }
            let startDisk = self.disk()
            let startFree = diskBytes("freeBytes")
            var written: Int64 = 0
            var stopReason = "reached floor"
            var retries = 0
            var minRawFree = startFree
            let started = Date()
            while true {
                // Important-usage capacity counts what iOS *would* purge on demand; raw free does
                // not. Filling to the raw floor (round 1) left ~47 GB purgeable and never made iOS
                // reclaim anything, so it never tested eviction. Fill against what iOS can reclaim.
                let important = diskBytes("importantBytes")
                if important < 0 { stopReason = "could not read importantBytes"; break }
                if important - Int64(chunk) < leave { break }
                minRawFree = min(minRawFree, diskBytes("freeBytes"))
                let url = dir.appendingPathComponent("ballast-\(UUID().uuidString).bin")
                do {
                    try data.write(to: url)
                    written += Int64(chunk)
                } catch {
                    // Raw space is gone and iOS purges asynchronously: give it time, then retry.
                    retries += 1
                    if retries > 30 { stopReason = "write failed after retries: \(error.localizedDescription)"; break }
                    Thread.sleep(forTimeInterval: 2)
                }
            }
            let endFree = diskBytes("freeBytes")
            // Bytes iOS reclaimed from elsewhere = what we wrote minus the raw free space we consumed.
            let purgedByIOS = written - (startFree - endFree)
            call.resolve(["writtenBytes": written, "stopReason": stopReason, "writeRetries": retries,
                          "minRawFreeBytes": minRawFree, "purgedByIOSBytes": purgedByIOS,
                          "seconds": Date().timeIntervalSince(started),
                          "diskBefore": startDisk, "disk": self.disk()])
        }
    }

    @objc func releaseBallast(_ call: CAPPluginCall) {
        let freed = ballastBytes()
        try? FileManager.default.removeItem(at: ballastDir)
        call.resolve(["freedBytes": freed, "disk": disk()])
    }

    @objc func loads(_ call: CAPPluginCall) {
        call.resolve(["entries": LoadLog.shared.entries()])
    }

    @objc func clearLoads(_ call: CAPPluginCall) {
        LoadLog.shared.clear()
        call.resolve()
    }
}
