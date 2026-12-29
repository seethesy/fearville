import Capacitor
import UIKit
import WebKit

class FearvilleBridgeViewController: CAPBridgeViewController {
    private var pendingInvite: URL?
    // The web view does not keep its delegate alive.
    private var stoppedPages: FearvilleStoppedPages?

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(FearvilleAuthPlugin())
        let navigation = FearvilleNavigationPlugin()
        navigation.initialInvite = pendingInvite
        pendingInvite = nil
        bridge?.registerPluginInstance(navigation)
        if let next = webView?.navigationDelegate as? NSObject & WKNavigationDelegate {
            stoppedPages = FearvilleStoppedPages(next: next) { [weak navigation] path in
                // Kept until the page that loads next listens for it.
                navigation?.notifyListeners(
                    "pageStopped", data: ["path": path], retainUntilConsumed: true)
            }
            webView?.navigationDelegate = stoppedPages
        }
        statusBarStyle = .lightContent
        webView?.backgroundColor = UIColor(red: 18 / 255, green: 13 / 255, blue: 20 / 255, alpha: 1)
        webView?.scrollView.backgroundColor = webView?.backgroundColor
    }

    func openInvite(_ url: URL) {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "FearvilleSiteURL") as? String,
            let site = URL(string: raw), FearvilleURLPolicy.invite(url, site: site)
        else { return }
        if let webView {
            webView.load(URLRequest(url: url))
        } else {
            pendingInvite = url
        }
    }
}

/// Stands in front of Capacitor's navigation delegate and hands every call on
/// to it. iOS can end a web page that takes too much memory or graphics work.
/// Capacitor then loads the page again; this tells which path it was on, and
/// nothing else, so that the new page can put it in a crash report.
private final class FearvilleStoppedPages: NSObject, WKNavigationDelegate {
    private let next: NSObject & WKNavigationDelegate
    private let stopped: (String) -> Void

    init(next: NSObject & WKNavigationDelegate, stopped: @escaping (String) -> Void) {
        self.next = next
        self.stopped = stopped
    }

    override func responds(to selector: Selector!) -> Bool {
        super.responds(to: selector) || next.responds(to: selector)
    }

    override func forwardingTarget(for selector: Selector!) -> Any? {
        next.responds(to: selector) ? next : super.forwardingTarget(for: selector)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // The web view may already have forgotten its own address.
        let page = webView.backForwardList.currentItem?.url ?? webView.url
        // Capacitor drops the old page's listeners first, so the word waits
        // for the new page.
        next.webViewWebContentProcessDidTerminate?(webView)
        stopped(page?.path ?? "/")
    }
}
