import UIKit
import WebKit

@MainActor
final class HostViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let trustedURL = URL(string: "https://d5vnphr62h-lang.github.io/fm1une/")!
    private let trustedHost = "d5vnphr62h-lang.github.io"
    private var webView: WKWebView!
    private var midiBridge: FM1MidiScriptBridge!

    override func viewDidLoad() {
        super.viewDidLoad()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(applicationWillTerminate),
            name: UIApplication.willTerminateNotification,
            object: nil
        )
        view.backgroundColor = .black

        let contentController = WKUserContentController()
        if let scriptURL = Bundle.main.url(forResource: "FM1MidiBridgeBootstrap", withExtension: "js"),
           let source = try? String(contentsOf: scriptURL, encoding: .utf8) {
            contentController.addUserScript(WKUserScript(
                source: source,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            ))
        }

        let configuration = WKWebViewConfiguration()
        configuration.userContentController = contentController
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []

        webView = WKWebView(frame: .zero, configuration: configuration)
        midiBridge = FM1MidiScriptBridge(webView: webView)
        contentController.addScriptMessageHandler(midiBridge, contentWorld: .page, name: "fm1Midi")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.scrollView.bounces = false
        webView.allowsBackForwardNavigationGestures = false
        webView.translatesAutoresizingMaskIntoConstraints = false

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])

        webView.load(URLRequest(url: trustedURL, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 30))
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        if isBeingDismissed || isMovingFromParent {
            midiBridge?.shutdown()
        }
    }

    @objc private func applicationWillTerminate() {
        midiBridge?.shutdown()
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url,
              url.scheme == "https",
              url.host == trustedHost,
              (url.port == nil || url.port == 443),
              (url.path == "/fm1une" || url.path.hasPrefix("/fm1une/")) else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    @available(iOS 15.0, *)
    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
        guard frame.isMainFrame,
              let url = frame.request.url,
              url.scheme == "https",
              url.host == trustedHost,
              (url.port == nil || url.port == 443),
              (url.path == "/fm1une" || url.path.hasPrefix("/fm1une/")),
              origin.protocol == "https",
              origin.host == trustedHost,
              type == .microphone else {
            decisionHandler(.deny)
            return
        }
        decisionHandler(.prompt)
    }
}
