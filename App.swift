// The recorder inside a web view set up as our iPhone app's (ios/InternationalCall/WebHost.swift, makeWebView): loads the
// test page, taps its button, prints what it says, then asks iOS to share the recording it kept.
import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: UIWindow?
    var web: WKWebView!
    let part = ProcessInfo.processInfo.environment["PART"] ?? ""

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        setvbuf(stdout, nil, _IONBF, 0)
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.preferredContentMode = .mobile
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        if #available(iOS 17.0, *) { config.preferences.inactiveSchedulingPolicy = .none }
        config.applicationNameForUserAgent = "Mobile/15E148 Safari/604.1 InternationalCalliOS/1.0.7"
        window = UIWindow(frame: UIScreen.main.bounds)
        let host = UIViewController()
        web = WKWebView(frame: UIScreen.main.bounds, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        host.view.addSubview(web)
        window?.rootViewController = host
        window?.makeKeyAndVisible()
        web.load(URLRequest(url: URL(string: "https://localhost:8123/" + part)!))
        DispatchQueue.main.asyncAfter(deadline: .now() + 200) { print("RESULT FAIL timed out"); exit(1) }
        return true
    }

    func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        if let trust = challenge.protectionSpace.serverTrust, challenge.protectionSpace.host == "localhost" { completionHandler(.useCredential, URLCredential(trust: trust)) } else { completionHandler(.performDefaultHandling, nil) }
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) { decisionHandler(.grant) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { print("RESULT FAIL load \(error)"); exit(1) }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        print("page loaded")
        web.evaluateJavaScript("document.getElementById('b').click(); 0") { _, e in if let e { print("click \(e)") } }
        drain()
    }
    func drain() {
        web.evaluateJavaScript("JSON.stringify(window.out.splice(0))") { value, error in
            if let error { print("drain \(error)") }
            let lines = (value as? String).flatMap { try? JSONDecoder().decode([String].self, from: Data($0.utf8)) } ?? []
            for line in lines { print(line) }
            if let result = lines.first(where: { $0.contains("RESULT") }) { self.share(passed: result.contains("PASS")); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.drain() }
        }
    }
    /// What a caller does with it, as components/RecordCall.tsx does it: the file is read ahead, and the share sheet is asked for in the tap itself.
    func share(passed: Bool) {
        web.callAsyncJavaScript("const l = await T.keptRecordings(); window.f = await T.recordingFile(l[0]); return f.name + ' ' + f.type + ' ' + f.size + ' bytes; canShare ' + navigator.canShare({ files: [f] });", arguments: [:], in: nil, in: .page) { answer in
            print("share: \(answer)")
            self.web.evaluateJavaScript("window.shared = 'waiting for the person'; navigator.share({ files: [window.f] }).then(() => { window.shared = 'done' }, (e) => { window.shared = 'refused ' + e.name + ' ' + e.message }); 0") { _, _ in
                DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
                    self.web.evaluateJavaScript("window.shared") { said, _ in
                        var top = self.window?.rootViewController
                        var names: [String] = []
                        while let next = top?.presentedViewController { names.append(String(describing: Swift.type(of: next))); top = next }
                        print("share asked in the tap: \(said ?? "nothing")")
                        print("on screen: \(names.isEmpty ? "nothing" : names.joined(separator: " > "))")
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { exit(passed ? 0 : 1) }
                    }
                }
            }
        }
    }
}
