import Foundation
import WebKit

@MainActor
final class FM1MidiScriptBridge: NSObject, WKScriptMessageHandlerWithReply {
    private weak var webView: WKWebView?
    private let service = CoreMIDIService()
    private let trustedURL: URL
    private let trustedPath: String
    private let trustedPathPrefix: String
    private var sendTimes: [TimeInterval] = []
    private let maximumSendsPerSecond = 250

    init(webView: WKWebView, trustedURL: URL) {
        self.webView = webView
        self.trustedURL = trustedURL
        let path = trustedURL.path.isEmpty ? "/" : trustedURL.path
        self.trustedPath = path.hasSuffix("/") ? String(path.dropLast()) : path
        self.trustedPathPrefix = path.hasSuffix("/") ? path : path + "/"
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
                guard Set(body.keys).isSubset(of: Set(["type", "options"])) else {
                    replyHandler(nil, "INVALID_REQUEST")
                    return
                }
                let options: [String: Any]
                if let rawOptions = body["options"] {
                    guard let parsedOptions = rawOptions as? [String: Any] else {
                        replyHandler(nil, "INVALID_REQUEST")
                        return
                    }
                    options = parsedOptions
                } else {
                    options = [:]
                }
                guard Set(options.keys).isSubset(of: Set(["sysex"])) else {
                    replyHandler(nil, "INVALID_REQUEST")
                    return
                }
                if let sysex = options["sysex"] {
                    guard let enabled = sysex as? Bool, enabled == false else {
                        replyHandler(nil, "SYSEX_NOT_SUPPORTED")
                        return
                    }
                }
                replyHandler(try service.start(), nil)

            case "send":
                guard Set(body.keys) == Set(["type", "portId", "bytes"]),
                      let portID = body["portId"] as? String,
                      !portID.isEmpty,
                      let rawBytes = body["bytes"] as? [NSNumber],
                      rawBytes.count == 3 else {
                    replyHandler(nil, "INVALID_REQUEST")
                    return
                }
                let values = rawBytes.map(\.doubleValue)
                guard values.allSatisfy({ $0.isFinite && $0.rounded() == $0 && (0...255).contains($0) }) else {
                    replyHandler(nil, "INVALID_MIDI_MESSAGE")
                    return
                }
                guard allowSend() else {
                    replyHandler(nil, "RATE_LIMITED")
                    return
                }
                try service.send(portID: portID, bytes: values.map { UInt8($0) })
                replyHandler(true, nil)

            case "close":
                guard Set(body.keys) == Set(["type"]) else {
                    replyHandler(nil, "INVALID_REQUEST")
                    return
                }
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

    func shutdown() {
        service.close()
    }

    private func isTrusted(_ message: WKScriptMessage) -> Bool {
        guard message.frameInfo.isMainFrame,
              let url = message.frameInfo.request.url else { return false }
        let origin = message.frameInfo.securityOrigin
        let validPort = (url.port ?? 443) == (trustedURL.port ?? 443)
        let validPath = url.path == trustedPath || url.path.hasPrefix(trustedPathPrefix)
        return origin.protocol == trustedURL.scheme &&
            origin.host == trustedURL.host &&
            url.scheme == trustedURL.scheme &&
            url.host == trustedURL.host &&
            validPort &&
            validPath
    }

    private func allowSend() -> Bool {
        let now = ProcessInfo.processInfo.systemUptime
        sendTimes.removeAll { now - $0 >= 1.0 }
        guard sendTimes.count < maximumSendsPerSecond else { return false }
        sendTimes.append(now)
        return true
    }

    private func dispatch(_ payload: [String: Any], kind: String) {
        guard let webView else { return }
        // Pass structured arguments to a fixed receiver; never interpolate native
        // payload content into executable JavaScript source.
        webView.callAsyncJavaScript(
            "window.__fm1MidiNativeDispatch(payload, kind)",
            arguments: ["payload": payload, "kind": kind],
            in: nil,
            in: .page
        ) { _ in }
    }
}
