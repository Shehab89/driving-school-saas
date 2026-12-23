import Foundation

/// Where the DriveDesk server lives. The build's default (Info.plist DriveDeskServerURL)
/// can be replaced by the user; their choice is remembered.
enum ServerAddress {
    private static let key = "server_url"

    static var startPath: String {
        Bundle.main.object(forInfoDictionaryKey: "DriveDeskStartPath") as? String ?? "/"
    }

    static var current: String {
        if let saved = UserDefaults.standard.string(forKey: key) { return saved }
        let built = (Bundle.main.object(forInfoDictionaryKey: "DriveDeskServerURL") as? String ?? "")
            .trimmingCharacters(in: .whitespaces)
        return normalise(built) ?? ""
    }

    static func save(_ url: String) { UserDefaults.standard.set(url, forKey: key) }

    static var startURL: URL? { current.isEmpty ? nil : URL(string: current + startPath) }

    /// A page on our own server, e.g. "/student/lessons/…" from a tapped notification.
    static func url(path: String) -> URL? { current.isEmpty ? nil : URL(string: current + path) }

    /// "app.school.nl" -> "https://app.school.nl"; keeps only scheme, host and port.
    static func normalise(_ raw: String) -> String? {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.isEmpty { return nil }
        if !s.contains("://") { s = "https://" + s }
        guard let c = URLComponents(string: s), let host = c.host, !host.isEmpty,
              let scheme = c.scheme?.lowercased(), scheme == "https" || scheme == "http" else { return nil }
        return "\(scheme)://\(host)" + (c.port.map { ":\($0)" } ?? "")
    }

    static func isOwn(_ url: URL) -> Bool {
        guard let server = URLComponents(string: current), let host = url.host else { return false }
        return host.caseInsensitiveCompare(server.host ?? "") == .orderedSame
            && url.port == server.port
            && (url.scheme == "https" || url.scheme == "http")
    }
}
