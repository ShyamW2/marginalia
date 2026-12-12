import SwiftUI
import WebKit
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MarginaliaBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The app's bridge. Its plugins are registered in `capacitorDidLoad()`, never in
/// `webViewConfiguration(for:)`: Capacitor 9 replaces the configuration's
/// `userContentController` after that returns, which silently drops anything added
/// there (NOTES.md "M50", CAPBridgeViewController.swift:303).
class MarginaliaBridgeViewController: CAPBridgeViewController {
    override open func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        MarginaliaWebView(frame: frame, configuration: configuration)
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(KeychainPlugin())
        bridge?.registerPluginInstance(OpenedFilesPlugin())
        bridge?.registerPluginInstance(VaultPlugin())
        bridge?.registerPluginInstance(ChatGPTPlugin())
        bridge?.registerPluginInstance(EditMenuPlugin())
    }
}

/// M54: over reading text, iOS's text edit menu is emptied, so the selection pill
/// is the only menu (decisions.md 2026-12-08 "M50.5 §A"). The selection handles
/// stay. The page learns this from `HostCapabilities.editMenu`, never from the
/// platform (IPAD.md §3.4).
///
/// - Only the **context** menu is touched. iPadOS builds its menu bar through the
///   same `buildMenu(with:)` (`builder.system == .main`), and that must survive.
/// - The root's children are replaced wholesale, rather than removing a list of
///   known identifiers that grows with every iOS release (Writing Tools, …).
/// - In an **editable field** (an API key, the annotation editor) the menu is
///   kept, or Paste would go with it. The page reports focus through
///   `EditMenuPlugin` (ios/src/main/editMenu.ts).
/// - `canPerformAction` is left alone, so ⌘C on a hardware keyboard still copies.
final class MarginaliaWebView: WKWebView {
    /// Main thread only.
    static var editableFocused = false

    override func buildMenu(with builder: UIMenuBuilder) {
        super.buildMenu(with: builder)
        guard builder.system == .context, !Self.editableFocused else { return }
        builder.replaceChildren(ofMenu: .root) { _ in [] }
    }
}

@objc(EditMenuPlugin)
public class EditMenuPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EditMenuPlugin"
    public let jsName = "MarginaliaEditMenu"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setEditableFocused", returnType: CAPPluginReturnPromise),
    ]

    @objc func setEditableFocused(_ call: CAPPluginCall) {
        let focused = call.getBool("focused") ?? false
        DispatchQueue.main.async {
            MarginaliaWebView.editableFocused = focused
            call.resolve()
        }
    }
}
