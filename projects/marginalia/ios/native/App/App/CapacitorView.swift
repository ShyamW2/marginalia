import SwiftUI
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
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(KeychainPlugin())
        bridge?.registerPluginInstance(OpenedFilesPlugin())
        bridge?.registerPluginInstance(VaultPlugin())
        bridge?.registerPluginInstance(ChatGPTPlugin())
    }
}
