import Foundation
import WebKit

@MainActor
final class FM1MidiScriptBridge: NSObject, WKScriptMessageHandlerWithReply {
    private weak var webView: WKWebView?
    private let service = CoreMIDIService()
    private let trustedHost = "d5vnphr62h-lang.github.io"

    init(webView: WKWebView) {
        self.webView = webView
        super.init()
        service.onMessage = { [weak self] event in self?.dispatch(event, kind: "message") }
        service.onStateChange = { [weak self] event in self?.dispatch(event, kind: "state") }
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard isTrusted(message) else {
            replyHandler(nil, "UNTRUSTED_ORIGIN")
            return
        }
        guard let body = message.body as? [String: Any],
              let type = body["type"] as? String else {
            replyHandler(nil, "INVALID_REQUEST")
            return
        }

        do {
            switch type {
            case "requestAccess":
                let options = body["options"] as? [String: Any] ?? [:]
                guard options["sysex"] as? Bool != true else {
                    replyHandler(nil, "SYSEX_NOT_SUPPORTED")
                    return
                }
                replyHandler(try service.start(), nil)
            case "send":
                guard let portID = body["portId"] as? String,
                      let rawBytes = body["bytes"] as? [NSNumber] else {
                    replyHandler(nil, "INVALID_REQUEST")
                    return
                }
                let values = rawBytes.map(\.doubleValue)
                guard values.allSatisfy({ $0.isFinite && $0.rounded() == $0 && (0...255).contains($0) }) else {
                    replyHandler(nil, "INVALID_MIDI_MESSAGE")
                    return
                }
                try service.send(portID: portID, bytes: values.map { UInt8($0) })
                replyHandler(true, nil)
            case "close":
                service.close()
                replyHandler(true, nil)
            default:
                replyHandler(nil, "UNKNOWN_REQUEST")
            }
        } catch let error as BridgeError {
            replyHandler(nil, error.code)
        } catch {
            replyHandler(nil, "NATIVE_MIDI_ERROR")
        }
    }

    private func isTrusted(_ message: WKScriptMessage) -> Bool {
        guard message.frameInfo.isMainFrame else { return false }
        let origin = message.frameInfo.securityOrigin
        let path = message.frameInfo.request.url?.path ?? ""
        return origin.protocol == "https" && origin.host == trustedHost && path.hasPrefix("/fm1une/")
    }

    private func dispatch(_ payload: [String: Any], kind: String) {
        guard let webView,
              let data = try? JSONSerialization.data(withJSONObject: payload, options: [.fragmentsAllowed]),
              let json = String(data: data, encoding: .utf8) else { return }
        let script = "window.__fm1MidiNativeDispatch && window.__fm1MidiNativeDispatch(\(json), '\(kind)');"
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

}
