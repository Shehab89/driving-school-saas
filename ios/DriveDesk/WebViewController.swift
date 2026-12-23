import UIKit
import UserNotifications
import WebKit

/// DriveDesk on iPhone: a full-screen view of the school's DriveDesk server.
/// Links to other sites (maps, CBR, Stripe, phone, e-mail) open in the phone's own apps.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private var webView: WKWebView!
    private let offline = UIStackView()
    private var downloadTargets: [ObjectIdentifier: URL] = [:]
    private var pendingPath: String?
    private var lastRegistered: (key: String, at: Date)?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "LaunchBackground")

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // keeps the sign-in between app starts
        config.applicationNameForUserAgent = "DriveDeskiOS/" + (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.translatesAutoresizingMaskIntoConstraints = false
        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pullToRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        buildOfflineView()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard webView.url == nil else { return }
        if let path = pendingPath, let url = ServerAddress.url(path: path) {
            pendingPath = nil
            webView.load(URLRequest(url: url))
        } else if let url = ServerAddress.startURL { webView.load(URLRequest(url: url)) } else { askServer(cancellable: false) }
    }

    // MARK: Push notifications

    /// A tapped notification: open its page (paths on our own server only).
    func open(path: String) {
        guard path.hasPrefix("/"), !path.hasPrefix("//") else { return }
        guard isViewLoaded, webView != nil, webView.url != nil, let url = ServerAddress.url(path: path) else { pendingPath = path; return }
        webView.load(URLRequest(url: url))
    }

    /// On a signed-in page: ask once for notifications, then tell the server this phone's address.
    private func afterSignedInPage(_ url: URL) {
        let path = url.path
        let open = ["/login", "/activate", "/reset", "/forgot", "/privacy", "/account-deletion"]
        // Signed out: whoever signs in next registers this phone straight away.
        if path.hasPrefix("/login") { lastRegistered = nil }
        guard ServerAddress.isOwn(url), path != "/", !open.contains(where: { path.hasPrefix($0) }) else { return }
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            DispatchQueue.main.async {
                switch settings.authorizationStatus {
                case .notDetermined:
                    center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                        if granted { DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() } }
                    }
                case .authorized, .provisional:
                    if Push.token == nil { UIApplication.shared.registerForRemoteNotifications() } else { self.registerPush() }
                default: break
                }
            }
        }
    }

    /// Posts the token from inside the page (uses the sign-in cookie) and keeps it in a
    /// "push_token" cookie, so signing out stops the messages for this phone.
    func registerPush() {
        guard isViewLoaded, let token = Push.token, let url = webView.url, ServerAddress.isOwn(url), let host = url.host else { return }
        let key = token
        if let last = lastRegistered, last.key == key, Date().timeIntervalSince(last.at) < 600 { return }
        lastRegistered = (key, Date())
        if let cookie = HTTPCookie(properties: [.domain: host, .path: "/", .name: "push_token", .value: token, .secure: "TRUE", .expires: Date().addingTimeInterval(365 * 86400)]) {
            webView.configuration.websiteDataStore.httpCookieStore.setCookie(cookie)
        }
        let body: [String: String] = ["platform": "ios", "appId": Bundle.main.bundleIdentifier ?? "", "token": token, "apnsEnv": Push.environment]
        // JSON text, then that text again as a JavaScript string literal.
        guard let json = try? JSONSerialization.data(withJSONObject: body), let text = String(data: json, encoding: .utf8),
              let literalData = try? JSONSerialization.data(withJSONObject: text, options: .fragmentsAllowed),
              let literal = String(data: literalData, encoding: .utf8) else { return }
        webView.evaluateJavaScript("fetch('/api/push/devices',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:\(literal)}).catch(function(){}); 0")
    }

    // MARK: No connection screen

    private func buildOfflineView() {
        let title = UILabel()
        title.text = L("offline_title")
        title.font = .boldSystemFont(ofSize: 22)
        let message = UILabel()
        message.text = L("offline_message")
        message.numberOfLines = 0
        message.textAlignment = .center
        message.textColor = .secondaryLabel
        var retryConfig = UIButton.Configuration.filled()
        retryConfig.title = L("retry")
        let retry = UIButton(configuration: retryConfig, primaryAction: UIAction { [weak self] _ in self?.reload() })
        let change = UIButton(type: .system, primaryAction: UIAction(title: L("change_server")) { [weak self] _ in self?.askServer(cancellable: true) })
        [title, message, retry, change].forEach(offline.addArrangedSubview)
        offline.axis = .vertical
        offline.alignment = .center
        offline.spacing = 12
        offline.isHidden = true
        offline.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offline)
        NSLayoutConstraint.activate([
            offline.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            offline.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 32),
            offline.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -32),
        ])
    }

    private func reload() {
        offline.isHidden = true
        webView.isHidden = false
        if webView.url == nil, let url = ServerAddress.startURL { webView.load(URLRequest(url: url)) } else { webView.reload() }
    }

    @objc private func pullToRefresh(_ sender: UIRefreshControl) {
        reload()
        sender.endRefreshing()
    }

    private func showOffline() {
        offline.isHidden = false
        webView.isHidden = true
    }

    /// Asks for the DriveDesk server address (first start, or "Change address").
    private func askServer(cancellable: Bool) {
        let alert = UIAlertController(title: L("setup_title"), message: L("setup_message"), preferredStyle: .alert)
        alert.addTextField { field in
            field.placeholder = "https://app.drivolt.nl"
            field.text = ServerAddress.current
            field.keyboardType = .URL
            field.autocapitalizationType = .none
            field.autocorrectionType = .no
        }
        alert.addAction(UIAlertAction(title: L("setup_save"), style: .default) { [weak self] _ in
            guard let self else { return }
            guard let url = ServerAddress.normalise(alert.textFields?.first?.text ?? "") else {
                let bad = UIAlertController(title: nil, message: L("setup_invalid"), preferredStyle: .alert)
                bad.addAction(UIAlertAction(title: "OK", style: .default) { _ in self.askServer(cancellable: cancellable) })
                self.present(bad, animated: true)
                return
            }
            ServerAddress.save(url)
            self.offline.isHidden = true
            self.webView.isHidden = false
            if let start = ServerAddress.startURL { self.webView.load(URLRequest(url: start)) }
        })
        if cancellable { alert.addAction(UIAlertAction(title: L("cancel"), style: .cancel)) }
        present(alert, animated: true)
    }

    // MARK: Navigation

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" || ServerAddress.isOwn(url) {
            return decisionHandler(action.shouldPerformDownload ? .download : .allow)
        }
        // Other sites and tel:/mailto:/maps open outside the app.
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
        let viewable = response.canShowMIMEType && !disposition.lowercased().hasPrefix("attachment")
        decisionHandler(viewable ? .allow : .download)
    }

    /// target="_blank" links: open in the same view, or outside if they lead elsewhere.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if ServerAddress.isOwn(url) { webView.load(action.request) } else { UIApplication.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let url = webView.url { afterSignedInPage(url) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { showOffline() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // MARK: Web page dialogs (confirm before delete, etc.)

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: L("cancel"), style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }

    // MARK: Downloads (invoice PDF, bookkeeping ZIP, calendar .ics) -> share sheet

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let target = dir.appendingPathComponent(suggestedFilename)
        downloadTargets[ObjectIdentifier(download)] = target
        completionHandler(target)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloadTargets.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
        present(share, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadTargets.removeValue(forKey: ObjectIdentifier(download))
        let a = UIAlertController(title: nil, message: L("download_failed"), preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default))
        present(a, animated: true)
    }
}

private func L(_ key: String) -> String { NSLocalizedString(key, comment: "") }
