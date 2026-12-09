import UIKit
import WebKit

/// DriveDesk on iPhone: a full-screen view of the school's DriveDesk server.
/// Links to other sites (maps, CBR, Stripe, phone, e-mail) open in the phone's own apps.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private var webView: WKWebView!
    private let offline = UIStackView()
    private var downloadTargets: [ObjectIdentifier: URL] = [:]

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
        if let url = ServerAddress.startURL { webView.load(URLRequest(url: url)) } else { askServer(cancellable: false) }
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
            field.placeholder = "https://app.drivedesk.nl"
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
