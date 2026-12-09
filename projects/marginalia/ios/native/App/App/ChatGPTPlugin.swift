import Foundation
import AuthenticationServices
import CryptoKit
import Network
import Security
import Capacitor

/// "Sign in with ChatGPT" for local apps (IPAD.md §4; developers.openai.com/siwc,
/// "ChatGPT plan usage for open-source and locally hosted apps", read 2026-12-09).
///
/// The flow is the documented self-serve one: the first sign-in registers this
/// install as a client (`client_id=dynamic_agent_client`), OpenAI returns the
/// issued client id on the callback, and every later sign-in and refresh uses
/// that. The redirect is a loopback URL, `http://127.0.0.1:<port>/auth/callback`,
/// which `ASWebAuthenticationSession` cannot return to by itself. So while the
/// sign-in sheet is open, this plugin listens on that port (bound to 127.0.0.1
/// only, so nothing off the device can reach it), takes the code from the
/// redirect, and dismisses the sheet.
///
/// The sign-in runs in the system's authentication session, never the app's
/// `WKWebView`: the docs say the authorization server may refuse embedded web views.
///
/// The refresh token and the issued client id stay here, in the Keychain under
/// their own service, apart from `KeychainPlugin`'s (whose `getAll` hands every
/// item to JavaScript). JavaScript only ever gets the one-hour access token.
@objc(ChatGPTPlugin)
public class ChatGPTPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "ChatGPTPlugin"
    public let jsName = "MarginaliaChatGPT"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "accessToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fetch", returnType: CAPPluginReturnCallback),
        CAPPluginMethod(name: "cancelFetch", returnType: CAPPluginReturnPromise),
    ]

    private let store = ChatGPTSessionStore()
    private var authSession: ASWebAuthenticationSession?
    private var loopback: LoopbackCallback?
    private let fetches = UpstreamFetches()

    // MARK: Methods

    @objc func status(_ call: CAPPluginCall) {
        Task { call.resolve(await store.status()) }
    }

    @objc func accessToken(_ call: CAPPluginCall) {
        let refresh = call.getBool("refresh") ?? false
        Task {
            do {
                let token = try await store.accessToken(forceRefresh: refresh)
                call.resolve(["accessToken": token.value, "expiresAt": token.expiresAt.timeIntervalSince1970 * 1000])
            } catch let error as ChatGPTAuthError {
                call.reject(error.message, error.code)
            } catch {
                call.reject(error.localizedDescription, "network")
            }
        }
    }

    @objc func signOut(_ call: CAPPluginCall) {
        Task {
            await store.signOut()
            call.resolve(await store.status())
        }
    }

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.authSession == nil else {
                call.reject("A sign-in is already open.", "busy")
                return
            }
            Task { @MainActor in
                do {
                    try await self.runSignIn()
                    call.resolve(await self.store.status())
                } catch let error as ChatGPTAuthError {
                    call.reject(error.message, error.code)
                } catch {
                    call.reject(error.localizedDescription, "failed")
                }
            }
        }
    }

    /// The Worker's requests to OpenAI's API, made here because WebKit refuses
    /// the Worker's own: a successful `/v1/responses` carries no
    /// `Access-Control-Allow-Origin` (NOTES.md "M53 Verify"). A callback method:
    /// it answers `{kind: "head"}`, then `{kind: "chunk", text}`s cut at newlines
    /// (so SSE lines and UTF-8 sequences arrive whole), then `{kind: "end"}`, or
    /// rejects once. Only `UpstreamFetches.allowed` URLs: this is not a general
    /// proxy for JavaScript.
    @objc func fetch(_ call: CAPPluginCall) {
        guard let id = call.getInt("id"),
              let urlString = call.getString("url"),
              UpstreamFetches.allowed.contains(urlString),
              let url = URL(string: urlString) else {
            call.reject("That URL is not one this app requests natively.", "refused")
            return
        }
        var request = URLRequest(url: url)
        request.httpMethod = call.getString("method") ?? "GET"
        request.timeoutInterval = 5 * 60
        for (name, value) in call.getObject("headers") ?? [:] {
            if let value = value as? String { request.setValue(value, forHTTPHeaderField: name) }
        }
        if let body = call.getString("body") { request.httpBody = Data(body.utf8) }

        // Set before returning, so the bridge keeps the call for every event.
        call.keepAlive = true
        let task = Task { [weak self] in
            defer {
                self?.fetches.remove(id)
                self?.bridge?.releaseCall(call)
            }
            do {
                let (bytes, response) = try await URLSession.shared.bytes(for: request)
                let http = response as? HTTPURLResponse
                var headers = JSObject()
                for (name, value) in http?.allHeaderFields ?? [:] { headers["\(name)"] = "\(value)" }
                call.resolve(["kind": "head", "status": http?.statusCode ?? 0, "headers": headers])
                var line = Data()
                for try await byte in bytes {
                    line.append(byte)
                    if byte == 0x0A {
                        call.resolve(["kind": "chunk", "text": String(decoding: line, as: UTF8.self)])
                        line.removeAll(keepingCapacity: true)
                    }
                }
                if !line.isEmpty { call.resolve(["kind": "chunk", "text": String(decoding: line, as: UTF8.self)]) }
                call.resolve(["kind": "end"])
            } catch {
                // Cancelled by the Worker: it has stopped listening, so say nothing.
                if Task.isCancelled || (error as? URLError)?.code == .cancelled { return }
                call.reject(error.localizedDescription, "network")
            }
        }
        fetches.add(id, task)
    }

    @objc func cancelFetch(_ call: CAPPluginCall) {
        if let id = call.getInt("id") { fetches.cancel(id) }
        call.resolve()
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    // MARK: The sign-in

    @MainActor
    private func runSignIn() async throws {
        let pkce = PKCE()
        let state = randomURLSafe(bytes: 24)
        let nonce = randomURLSafe(bytes: 24)
        let listener = try await LoopbackCallback.start()
        loopback = listener
        defer {
            listener.stop()
            loopback = nil
            authSession = nil
        }
        let redirectURI = "http://127.0.0.1:\(listener.port)/auth/callback"
        let saved = await store.savedClient()
        let url = ChatGPTOAuth.authorizeURL(
            client: saved, redirectURI: redirectURI, state: state, nonce: nonce,
            challenge: pkce.challenge, hostId: await store.hostId()
        )

        // The session completes only when cancelled (by the reader, or by us once
        // the loopback has the code): its callback scheme is never navigated to.
        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "marginalia-chatgpt-unused") { _, _ in
            listener.finish(.cancelled)
        }
        session.presentationContextProvider = self
        // Shares Safari's cookies, so a reader already signed in to ChatGPT there
        // is not asked for a password again.
        session.prefersEphemeralWebBrowserSession = false
        authSession = session
        guard session.start() else { throw ChatGPTAuthError(code: "failed", message: "The sign-in sheet could not open.") }

        let result = await listener.result()
        session.cancel()

        let query: [String: String]
        switch result {
        case .cancelled:
            throw ChatGPTAuthError(code: "cancelled", message: "Sign-in cancelled.")
        case .callback(let q):
            query = q
        }
        if let error = query["error"] {
            // Consent declined, or the result carries no plan permission.
            let detail = query["error_description"] ?? error
            throw ChatGPTAuthError(code: "denied", message: "ChatGPT did not allow access: \(detail)")
        }
        guard query["state"] == state, let code = query["code"] else {
            throw ChatGPTAuthError(code: "failed", message: "The sign-in returned an unexpected answer. Try again.")
        }
        // A new registration returns the issued client id; a later sign-in may omit it.
        guard let clientId = query["client_id"] ?? saved else {
            throw ChatGPTAuthError(code: "failed", message: "ChatGPT did not return a client id. Try again.")
        }
        let tokens = try await ChatGPTOAuth.exchange(code: code, clientId: clientId, verifier: pkce.verifier, redirectURI: redirectURI)
        guard tokens.scopes.contains("chatgpt.tokens.use.direct") else {
            await store.saveClient(clientId)
            throw ChatGPTAuthError(code: "denied", message: "Signed in, but this account did not allow ChatGPT plan usage for Marginalia.")
        }
        await store.save(clientId: clientId, tokens: tokens)
    }
}

// MARK: - Upstream requests

/// The in-flight `fetch` tasks by the Worker's id. Plugin methods arrive on the
/// bridge's queue and tasks finish on their own, so access is locked.
final class UpstreamFetches {
    /// Must match worker/upstream.ts's `UPSTREAM_URLS`.
    static let allowed: Set<String> = [
        "https://api.openai.com/v1/responses",
        "https://api.openai.com/v1/models",
    ]

    private var tasks: [Int: Task<Void, Never>] = [:]
    private let lock = NSLock()

    func add(_ id: Int, _ task: Task<Void, Never>) {
        lock.lock(); defer { lock.unlock() }
        tasks[id] = task
    }

    func remove(_ id: Int) {
        lock.lock(); defer { lock.unlock() }
        tasks[id] = nil
    }

    func cancel(_ id: Int) {
        lock.lock()
        let task = tasks.removeValue(forKey: id)
        lock.unlock()
        task?.cancel()
    }
}

// MARK: - Errors

struct ChatGPTAuthError: Error {
    /// Read by the Worker: "signed_out", "cancelled", "denied", "network", "failed", "busy".
    let code: String
    let message: String
}

// MARK: - OAuth (auth.openai.com)

struct TokenResponse {
    let accessToken: String
    let refreshToken: String?
    let idToken: String?
    let expiresIn: TimeInterval
    let scopes: Set<String>
}

enum ChatGPTOAuth {
    static let authorize = URL(string: "https://auth.openai.com/api/accounts/authorize")!
    static let token = URL(string: "https://auth.openai.com/api/accounts/oauth/token")!
    static let discovery = URL(string: "https://auth.openai.com/.well-known/openid-configuration")!
    static let resource = "https://api.openai.com/v1"
    static let scope = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"
    static let appName = "Marginalia"

    static func authorizeURL(client: String?, redirectURI: String, state: String, nonce: String, challenge: String, hostId: String) -> URL {
        var items = [
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "client_id", value: client ?? "dynamic_agent_client"),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "scope", value: scope),
            URLQueryItem(name: "resource", value: resource),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "nonce", value: nonce),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "ext_agent_host_id", value: hostId),
        ]
        // Only a first registration names the app; later sign-ins reuse the issued client.
        if client == nil { items.append(URLQueryItem(name: "agent_name_hint", value: appName)) }
        var components = URLComponents(url: authorize, resolvingAgainstBaseURL: false)!
        components.queryItems = items
        return components.url!
    }

    static func exchange(code: String, clientId: String, verifier: String, redirectURI: String) async throws -> TokenResponse {
        try await post(token, [
            "grant_type": "authorization_code",
            "client_id": clientId,
            "code": code,
            "code_verifier": verifier,
            "redirect_uri": redirectURI,
            "resource": resource,
        ])
    }

    static func refresh(refreshToken: String, clientId: String) async throws -> TokenResponse {
        // No `scope`: omitting it keeps the grant as it is.
        try await post(token, [
            "grant_type": "refresh_token",
            "client_id": clientId,
            "refresh_token": refreshToken,
            "resource": resource,
        ])
    }

    static func revoke(refreshToken: String, clientId: String) async {
        guard let (data, _) = try? await URLSession.shared.data(from: discovery),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let endpoint = (json["revocation_endpoint"] as? String).flatMap(URL.init(string:)) else { return }
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = form(["token": refreshToken, "token_type_hint": "refresh_token", "client_id": clientId])
        _ = try? await URLSession.shared.data(for: request)
    }

    /// Terminal refresh failures (errors-and-recovery): the tokens are cleared
    /// and the reader signs in again. Anything else is transient and keeps them.
    static let unusableRefresh: Set<String> = [
        "invalid_grant", "invalid_refresh_token", "token_expired",
        "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused",
    ]

    private static func post(_ url: URL, _ fields: [String: String]) async throws -> TokenResponse {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = form(fields)
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw ChatGPTAuthError(code: "network", message: "Couldn't reach ChatGPT: \(error.localizedDescription)")
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
        guard (200..<300).contains(status), let access = json["access_token"] as? String else {
            let error = (json["error"] as? String) ?? ((json["error"] as? [String: Any])?["code"] as? String) ?? "http_\(status)"
            let description = (json["error_description"] as? String) ?? error
            if unusableRefresh.contains(error) || error == "invalid_client" {
                throw ChatGPTAuthError(code: "signed_out", message: "Sign in with ChatGPT again: \(description)")
            }
            throw ChatGPTAuthError(code: status >= 500 || status == 0 ? "network" : "failed", message: description)
        }
        let scope = (json["scope"] as? String) ?? ""
        return TokenResponse(
            accessToken: access,
            refreshToken: json["refresh_token"] as? String,
            idToken: json["id_token"] as? String,
            expiresIn: (json["expires_in"] as? NSNumber)?.doubleValue ?? 3600,
            scopes: Set(scope.split(whereSeparator: { $0 == " " || $0 == "+" }).map(String.init))
        )
    }

    static func form(_ fields: [String: String]) -> Data {
        var allowed = CharacterSet.urlQueryAllowed
        allowed.remove(charactersIn: "+&=/:?")
        return fields.map { key, value in
            "\(key)=\(value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value)"
        }.joined(separator: "&").data(using: .utf8)!
    }
}

// MARK: - The session, in the Keychain

/// Serializes every read and refresh: refresh tokens rotate, so two refreshes
/// at once would spend the same one twice and sign the reader out.
actor ChatGPTSessionStore {
    struct Session: Codable {
        var refreshToken: String
        var accessToken: String
        var expiresAt: Date
        var email: String?
    }

    struct AccessToken {
        let value: String
        let expiresAt: Date
    }

    private let keychain = ChatGPTKeychain()
    private var refreshing: Task<AccessToken, Error>?

    func status() -> [String: Any] {
        guard let session: Session = keychain.read("session") else { return ["signedIn": false, "email": NSNull()] }
        return ["signedIn": true, "email": session.email ?? NSNull()]
    }

    func savedClient() -> String? { keychain.readString("client-id") }

    func saveClient(_ clientId: String) { keychain.writeString("client-id", clientId) }

    /// Stable and opaque, sent on every authorization (`ext_agent_host_id`).
    /// The documented UUID form is `urn:uuid:` + a hyphenated UUIDv4; a bare
    /// UUID is refused with `invalid_authorize_request` (probed 2026-12-09).
    func hostId() -> String {
        if let id = keychain.readString("host-id"), id.hasPrefix("urn:uuid:") { return id }
        let id = "urn:uuid:" + UUID().uuidString.lowercased()
        keychain.writeString("host-id", id)
        return id
    }

    func save(clientId: String, tokens: TokenResponse) {
        saveClient(clientId)
        guard let refresh = tokens.refreshToken else { return }
        keychain.write("session", Session(
            refreshToken: refresh,
            accessToken: tokens.accessToken,
            expiresAt: Date().addingTimeInterval(tokens.expiresIn),
            email: tokens.idToken.flatMap(Self.email(fromIdToken:))
        ))
    }

    func accessToken(forceRefresh: Bool) async throws -> AccessToken {
        guard let session: Session = keychain.read("session") else {
            throw ChatGPTAuthError(code: "signed_out", message: "Not signed in to ChatGPT.")
        }
        if !forceRefresh && session.expiresAt.timeIntervalSinceNow > 120 {
            return AccessToken(value: session.accessToken, expiresAt: session.expiresAt)
        }
        if let refreshing { return try await refreshing.value }
        let task = Task { try await self.refresh(session) }
        refreshing = task
        defer { refreshing = nil }
        return try await task.value
    }

    private func refresh(_ session: Session) async throws -> AccessToken {
        guard let clientId = savedClient() else {
            keychain.remove("session")
            throw ChatGPTAuthError(code: "signed_out", message: "Sign in with ChatGPT again.")
        }
        do {
            let tokens = try await ChatGPTOAuth.refresh(refreshToken: session.refreshToken, clientId: clientId)
            let next = Session(
                refreshToken: tokens.refreshToken ?? session.refreshToken,
                accessToken: tokens.accessToken,
                expiresAt: Date().addingTimeInterval(tokens.expiresIn),
                email: tokens.idToken.flatMap(Self.email(fromIdToken:)) ?? session.email
            )
            keychain.write("session", next)
            return AccessToken(value: next.accessToken, expiresAt: next.expiresAt)
        } catch let error as ChatGPTAuthError where error.code == "signed_out" {
            // Clear only on a terminal refresh error, never on a network blip.
            keychain.remove("session")
            throw error
        }
    }

    func signOut() async {
        if let session: Session = keychain.read("session"), let clientId = savedClient() {
            await ChatGPTOAuth.revoke(refreshToken: session.refreshToken, clientId: clientId)
        }
        // The issued client id and host id stay: the docs reuse them for the next sign-in.
        keychain.remove("session")
    }

    /// For display only (the account line in Settings), so the ID token's
    /// signature is not checked: nothing is authorized on the strength of it.
    static func email(fromIdToken token: String) -> String? {
        let parts = token.split(separator: ".")
        guard parts.count >= 2 else { return nil }
        var payload = String(parts[1]).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while payload.count % 4 != 0 { payload += "=" }
        guard let data = Data(base64Encoded: payload),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return json["email"] as? String
    }
}

/// This-device-only items, like `KeychainPlugin`'s, under a service of their own.
struct ChatGPTKeychain {
    private let service = (Bundle.main.bundleIdentifier ?? "marginalia") + ".chatgpt"

    private func query(_ account: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
    }

    func readString(_ account: String) -> String? {
        var q = query(account)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    func writeString(_ account: String, _ value: String) {
        let data = Data(value.utf8)
        if SecItemUpdate(query(account) as CFDictionary, [kSecValueData as String: data] as CFDictionary) == errSecSuccess { return }
        var add = query(account)
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    func read<T: Decodable>(_ account: String) -> T? {
        guard let string = readString(account), let data = string.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }

    func write<T: Encodable>(_ account: String, _ value: T) {
        guard let data = try? JSONEncoder().encode(value), let string = String(data: data, encoding: .utf8) else { return }
        writeString(account, string)
    }

    func remove(_ account: String) {
        SecItemDelete(query(account) as CFDictionary)
    }
}

// MARK: - PKCE

struct PKCE {
    let verifier: String
    let challenge: String

    init() {
        verifier = randomURLSafe(bytes: 48)
        challenge = base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
    }
}

func randomURLSafe(bytes count: Int) -> String {
    var bytes = [UInt8](repeating: 0, count: count)
    _ = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
    return base64URL(Data(bytes))
}

func base64URL(_ data: Data) -> String {
    data.base64EncodedString()
        .replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
}

// MARK: - The loopback redirect

/// A one-shot HTTP listener on 127.0.0.1 for the OAuth redirect. It answers the
/// first `GET /auth/callback` with a short page and hands back its query; any
/// other path gets a 404 and the listener keeps waiting.
final class LoopbackCallback {
    enum Outcome {
        case callback([String: String])
        case cancelled
    }

    let port: UInt16
    private let listener: NWListener
    private let queue = DispatchQueue(label: "marginalia.chatgpt.loopback")
    private var outcome: Outcome?
    private var waiter: CheckedContinuation<Outcome, Never>?

    private init(listener: NWListener, port: UInt16) {
        self.listener = listener
        self.port = port
    }

    /// The docs' example port first, then any free one ("only the port may vary").
    static func start() async throws -> LoopbackCallback {
        for port in [NWEndpoint.Port(rawValue: 1455)!, .any] {
            if let started = try? await start(on: port) { return started }
        }
        throw ChatGPTAuthError(code: "failed", message: "Couldn't open the sign-in callback on this device.")
    }

    private static func start(on port: NWEndpoint.Port) async throws -> LoopbackCallback {
        let parameters = NWParameters.tcp
        parameters.allowLocalEndpointReuse = true
        // Bound to loopback only: nothing on the network can reach it.
        parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: port)
        let listener = try NWListener(using: parameters)
        let queue = DispatchQueue(label: "marginalia.chatgpt.loopback.start")
        let ready: UInt16 = try await withCheckedThrowingContinuation { continuation in
            var resumed = false
            listener.stateUpdateHandler = { state in
                guard !resumed else { return }
                switch state {
                case .ready:
                    resumed = true
                    continuation.resume(returning: listener.port?.rawValue ?? 0)
                case .failed(let error), .waiting(let error):
                    // `.waiting` is a port in use on loopback: try the next one.
                    resumed = true
                    listener.cancel()
                    continuation.resume(throwing: error)
                default:
                    break
                }
            }
            listener.newConnectionHandler = { _ in }
            listener.start(queue: queue)
        }
        let callback = LoopbackCallback(listener: listener, port: ready)
        listener.newConnectionHandler = { [weak callback] connection in callback?.accept(connection) }
        return callback
    }

    func result() async -> Outcome {
        await withCheckedContinuation { continuation in
            queue.async {
                if let outcome = self.outcome { continuation.resume(returning: outcome) } else { self.waiter = continuation }
            }
        }
    }

    func finish(_ outcome: Outcome) {
        queue.async {
            guard self.outcome == nil else { return }
            self.outcome = outcome
            self.waiter?.resume(returning: outcome)
            self.waiter = nil
        }
    }

    func stop() {
        listener.cancel()
    }

    private func accept(_ connection: NWConnection) {
        connection.start(queue: queue)
        receive(connection, buffer: Data())
    }

    private func receive(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16_384) { [weak self] data, _, isComplete, error in
            guard let self else { return }
            var buffer = buffer
            if let data { buffer.append(data) }
            if let end = buffer.range(of: Data("\r\n\r\n".utf8)) {
                self.respond(connection, head: String(decoding: buffer[..<end.lowerBound], as: UTF8.self))
            } else if isComplete || error != nil || buffer.count > 65_536 {
                connection.cancel()
            } else {
                self.receive(connection, buffer: buffer)
            }
        }
    }

    private func respond(_ connection: NWConnection, head: String) {
        let target = head.split(separator: "\r\n").first?.split(separator: " ").dropFirst().first.map(String.init) ?? ""
        let components = URLComponents(string: "http://127.0.0.1\(target)")
        let isCallback = components?.path == "/auth/callback"
        var query: [String: String] = [:]
        for item in components?.queryItems ?? [] { query[item.name] = item.value ?? "" }

        let body = isCallback
            ? "<!doctype html><meta name=viewport content='width=device-width'><title>Marginalia</title><body style='font:17px -apple-system;text-align:center;padding:3em'>Signed in. Returning to Marginalia…</body>"
            : "Not found"
        let status = isCallback ? "200 OK" : "404 Not Found"
        let response = "HTTP/1.1 \(status)\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: \(body.utf8.count)\r\nConnection: close\r\n\r\n\(body)"
        connection.send(content: Data(response.utf8), completion: .contentProcessed { _ in connection.cancel() })
        if isCallback { finish(.callback(query)) }
    }
}
