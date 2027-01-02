import SwiftUI
import WebKit
import Security

enum DeskError: LocalizedError {
    case signedOut, denied, unavailable, locked, incompatible, uncertain, changed
    var errorDescription: String? {
        switch self {
        case .signedOut: "Sign in to Vision again to open your workspace."
        case .changed: "The record changed. Refresh to check its current status."
        case .denied: "Access unavailable. Check your workspace permissions."
        case .unavailable: "Couldn’t reach Tailored Agents. Check your connection and refresh."
        case .locked: "Unlock this iPhone to use protected storage."
        case .incompatible: "This view needs a workspace update. Open the full dashboard for now."
        case .uncertain: "Result unknown. Refresh the original record before taking another action."
        }
    }
}

enum Vault {
    private static func query(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.tailoredagents.workspace.native",
         kSecAttrAccount as String: key]
    }
    static func read(_ key: String) throws -> Data? {
        var q = query(key)
        q[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw DeskError.locked }
        return data
    }
    static func save(_ key: String, _ data: Data?) throws {
        var q = query(key)
        guard let data else {
            let result = SecItemDelete(q as CFDictionary)
            guard result == errSecSuccess || result == errSecItemNotFound else { throw DeskError.locked }
            return
        }
        let values = [kSecValueData as String: data]
        let result = SecItemUpdate(q as CFDictionary, values as CFDictionary)
        if result == errSecSuccess { return }
        guard result == errSecItemNotFound else { throw DeskError.locked }
        q[kSecValueData as String] = data
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        guard SecItemAdd(q as CFDictionary, nil) == errSecSuccess else { throw DeskError.locked }
    }
}

private final class StopRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor
final class NativeSession: NSObject, ObservableObject, WKHTTPCookieStoreObserver {
    @Published var person: Employee?
    @Published var error: String?
    @Published var tab: Desk = .home
    @Published var locked = false
    @Published var inFullView = false
    @Published var checking = true
    @Published var epoch = UUID()
    var close: (URL?) -> Void = { _ in }
    var applyAppearance: (String) -> Void = { _ in }
    var showMail: () -> Void = {}
    var needsSignIn: () -> Void = {}
    var authenticated: () -> Void = {}
    var identityChanged: () -> Void = {}
    private var checkAgain = false
    private let cookies = WKWebsiteDataStore.default().httpCookieStore
    private let transport: URLSession
    private var validating = false
    private var credential: Data?
    private var mock = false
    #if DEBUG
    private var fixtureConnected = false
    private var dialogue = FixtureDialogue()
    private var fixtureDecision: String?
    private var fixtureAnswer: String?
    private var fixtureMeetingRead = false
    private var fixtureReceiptsRead = false
    #endif
    var preview: Bool { mock }
    // Shared by all entry points in this sign-in. Never retry a decision after a lost response.
    private var reviewSubmissions = Set<String>()
    func beginReview(_ id: String) -> Bool { reviewSubmissions.insert(id).inserted }
    func submittedReview(_ id: String) -> Bool { reviewSubmissions.contains(id) }
    var draftKey: String { "draft/\(person?.workspace ?? "")/\(person?.id ?? "")/" }

    override init() {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 20
        transport = URLSession(configuration: config, delegate: StopRedirects(), delegateQueue: nil)
        super.init()
        #if DEBUG
        mock = ProcessInfo.processInfo.arguments.contains("-fictional-workspace")
        #endif
        if !mock { cookies.add(self) }
    }

    private func current() async -> Data? {
        let all: [HTTPCookie] = await withCheckedContinuation { continuation in
            cookies.getAllCookies { continuation.resume(returning: $0) }
        }
        guard let cookie = NativePolicy.session(all) else { return nil }
        return Data("\(cookie.name)=\(cookie.value)".utf8)
    }

    func cookiesDidChange(in cookieStore: WKHTTPCookieStore) {
        Task {
            let previous = credential
            let latest = await current()
            guard !locked, previous == credential, latest != previous else { return }
            if previous != nil { invalidate() }
            if latest != nil { await activate() }
            else { needsSignIn() }
        }
    }

    func invalidate() {
        #if DEBUG
        fixtureConnected = false
        dialogue = FixtureDialogue()
        fixtureDecision = nil
        fixtureAnswer = nil
        fixtureMeetingRead = false
        fixtureReceiptsRead = false
        #endif
        reviewSubmissions.removeAll()
        let hadIdentity = person != nil
        epoch = UUID()
        person = nil
        credential = nil
        tab = .home
        checking = false
        error = DeskError.signedOut.localizedDescription
        if !mock { try? Vault.save("session", nil) }
        if hadIdentity { identityChanged() }
    }

    func activate() async {
        guard !locked else { return }
        guard !validating else { checkAgain = true; return }
        validating = true
        let ticket = epoch
        defer {
            validating = false
            if checkAgain {
                checkAgain = false
                Task { await activate() }
            } else { checking = false }
        }
        do {
            if !mock {
                let token = await current()
                guard ticket == epoch, !locked else { return }
                guard let token else { throw DeskError.signedOut }
                if let credential, credential != token { invalidate(); checkAgain = true; return }
                try Vault.save("session", token)
                credential = token
            }
            let profile: Employee
            do {
                profile = try await get("/api/mobile/v1?view=profile")
            } catch DeskError.incompatible {
                // A companion can be installed before the dashboard projection is deployed.
                struct Identity: Decodable {
                    struct User: Decodable { let id, name: String }
                    let user: User
                }
                let identity: Identity = try await get("/api/auth/get-session")
                let state: Chat = try await get("/api/assistant/chat")
                profile = Employee(id: identity.user.id, name: identity.user.name,
                                   role: state.viewer ? "viewer" : "employee", workspace: "legacy", finance: false)
            }
            guard ticket == epoch, !locked else { return }
            if let old = person, old.id != profile.id || old.workspace != profile.workspace ||
                old.role != profile.role || old.finance != profile.finance {
                epoch = UUID()
                tab = .home
                identityChanged()
            }
            error = nil
            person = profile
            authenticated()
        } catch {
            guard ticket == epoch, !locked else { return }
            invalidate()
            self.error = error.localizedDescription
            if case DeskError.signedOut = error { needsSignIn() }
        }
    }

    func signOut() async throws {
        #if DEBUG
        if mock {
            invalidate()
            needsSignIn()
            return
        }
        #endif
        guard !mock, let credential else { throw DeskError.signedOut }
        _ = try await request("/api/auth/sign-out", body: Data("{}".utf8))
        let all: [HTTPCookie] = await withCheckedContinuation { continuation in
            cookies.getAllCookies { continuation.resume(returning: $0) }
        }
        guard let cookie = NativePolicy.session(all),
              Data("\(cookie.name)=\(cookie.value)".utf8) == credential else { invalidate(); return }
        await cookies.deleteCookie(cookie)
        invalidate()
        PushCoordinator.shared.dashboardSignedOut()
        needsSignIn()
    }

    func open(_ path: String) {
        guard let url = NativePolicy.destination(path) else { return }
        close(url)
    }

    func get<T: Decodable>(_ path: String, query: [URLQueryItem] = []) async throws -> T {
        let data = try await request(path, query: query)
        guard let value = try? JSONDecoder().decode(T.self, from: data) else { throw DeskError.incompatible }
        return value
    }

    // This is a build gate, never an entitlement. The relay checks enrollment,
    // role, private thread, lease and allowance on each attempted call.
    func offersLiveAudio(_ chat: Chat?, thread: String) -> Bool {
        guard let chat, chat.canTalk, !locked, !inFullView, person?.viewer == false,
              UUID(uuidString: thread) != nil, chat.threads.contains(where: { $0.id == thread }) else { return false }
        #if DEBUG && targetEnvironment(simulator)
        if mock { return fixturePort != nil }
        #endif
        #if TA_INTERNAL && TA_LIVE_PILOT
        // The earlier text-turn voiceAgent switch is independent of this relay.
        return !mock
        #else
        return false
        #endif
    }

    #if DEBUG && targetEnvironment(simulator)
    private var fixturePort: UInt16? {
        guard mock, let value = ProcessInfo.processInfo.environment["FICTIONAL_LIVE_PORT"],
              let port = UInt16(value), port > 1024 else { return nil }
        return port
    }
    #endif

    func liveSocket(_ chat: Chat?, thread: String, ticket: UUID) async throws -> URLSessionWebSocketTask {
        guard epoch == ticket, offersLiveAudio(chat, thread: thread), !Task.isCancelled else { throw DeskError.denied }
        #if DEBUG && targetEnvironment(simulator)
        if let port = fixturePort {
            var request = try LiveWire.request(cookie: Data("fixture=local".utf8))
            request.url = URL(string: "ws://127.0.0.1:\(port)/api/assistant/live")
            return transport.webSocketTask(with: request)
        }
        #endif
        #if TA_INTERNAL && TA_LIVE_PILOT
        guard !mock, let credential, let token = try Vault.read("session"), token == credential,
              await current() == token, self.credential == token, epoch == ticket,
              offersLiveAudio(chat, thread: thread), !Task.isCancelled else { throw DeskError.signedOut }
        return transport.webSocketTask(with: try LiveWire.request(cookie: token))
        #else
        throw DeskError.denied
        #endif
    }

    func request(_ path: String, query: [URLQueryItem] = [], body: Data? = nil,
                 upload: String? = nil, binary: Bool = false) async throws -> Data {
        guard path.hasPrefix("/api/"), var parts = URLComponents(string: NativePolicy.origin + path),
              parts.host == "www.tailoredagents.com" else { throw DeskError.denied }
        if !query.isEmpty { parts.queryItems = (parts.queryItems ?? []) + query }
        guard let url = parts.url else { throw DeskError.denied }
        #if DEBUG
        if mock {
            if url.path == "/api/meetings", body == nil,
               ProcessInfo.processInfo.arguments.contains("-fictional-meetings") {
                let sample = "00000000-0000-4000-8000-000000000071"
                if let id = parts.queryItems?.first(where: { $0.name == "id" })?.value {
                    guard id == sample, !fixtureMeetingRead else { throw DeskError.denied }
                    fixtureMeetingRead = true
                    return Data(#"{"id":"\#(sample)","workspace_id":"demo","owner_user_id":"owner","owner_name":"Taylor","visibility":"team","title":"Sample intake","created_at":"2027-01-01T12:00:00Z","expires_at":"2099-01-01T00:00:00Z","status":"review","review_notes":"Check sample timing.","error_code":"partial_transcript","findings":{"summary":"Discussed timing.","findings":[{"category":"commitment","detail":"Review on Tuesday","basis":"stated","evidence":"Tuesday works for me."}]}}"#.utf8)
                }
                return Data(#"{"items":[{"id":"\#(sample)","title":"Sample intake","created_at":"2027-01-01T12:00:00Z","status":"review","error_code":"partial_transcript"}],"hasMore":false,"page":1}"#.utf8)
            }
            if ProcessInfo.processInfo.arguments.contains("-fictional-requests") {
                let sampleID = "00000000-0000-4000-8000-000000000010"
                if url.path == "/api/assistant/work", body == nil {
                    return Data(#"{"work":[],"notifications":[],"handoffs":[{"id":"\#(sampleID)","direction":"incoming","status":"pending","person":"Taylor","summary":"Check the sample","relationship":"Example","dueAt":"2031-01-01T12:00:00Z","url":"/dashboard/relationships/lead/\#(sampleID)"}]}"#.utf8)
                }
                if url.path == "/api/assistant/deliverables" {
                    if let body {
                        let answer = try JSONDecoder().decode([String:String].self, from: body)
                        guard fixtureAnswer == nil, answer.count == 4, answer["operation"] == "reply",
                              answer["questionId"] == sampleID, answer["answer"] == "Checked",
                              let key = answer["id"], UUID(uuidString: key) != nil else { throw DeskError.denied }
                        fixtureAnswer = key
                        throw DeskError.uncertain
                    }
                    guard query.first?.name == "questions" else { throw DeskError.denied }
                    let replies = fixtureAnswer.map { #"{"id":"\#($0)","text":"Checked","mine":true}"# } ?? ""
                    return Data(#"{"enabled":true,"items":[{"id":"\#(sampleID)","author":false,"person":"Taylor","question":"Sample ready?","incoming":true,"answers":[\#(replies)]}]}"#.utf8)
                }
            }
            if url.path == "/api/assistant/receipts", body == nil,
               ProcessInfo.processInfo.arguments.contains("-fictional-receipts") {
                guard !fixtureReceiptsRead else { throw DeskError.denied }
                fixtureReceiptsRead = true
                return Data(#"""
                [
                  {"id":"\#(ReviewSample.id)","channel":"Email","outcome":"Needs your review","checked":"2027-01-02T12:00:00Z","canCheck":false},
                  {"id":"00000000-0000-4000-8000-000000000008","channel":"Email","outcome":"Mail accepted · Delivery unconfirmed","checked":"2027-01-02T11:00:00Z","canCheck":true},
                  {"id":"00000000-0000-4000-8000-000000000009","channel":"Text","outcome":"Delivered","checked":"2027-01-02T10:00:00Z","canCheck":false}
                ]
                """#.utf8)
            }
            if ProcessInfo.processInfo.arguments.contains("-fictional-review") {
                if url.path == "/api/assistant/work", body == nil {
                    return Data(#"{"work":[{"id":"sample","threadId":"00000000-0000-4000-8000-000000000001","title":"Review sample email","status":"waiting","reviewUrl":"/dashboard/assistant?action=\#(ReviewSample.id)"}],"notifications":[]}"#.utf8)
                }
                if url.path == "/api/assistant/reviews" {
                    if let body {
                        let fields = try JSONDecoder().decode([String:String].self, from: body)
                        guard fixtureDecision == nil, fields.count == 3, fields["id"] == ReviewSample.id,
                              fields["inputHash"] == ReviewSample.version, let op = fields["operation"],
                              ["approve","reject"].contains(op) else { throw DeskError.denied }
                        fixtureDecision = op
                        if ProcessInfo.processInfo.arguments.contains("-fictional-lost-response") { throw DeskError.uncertain }
                    } else if query.first?.value != ReviewSample.id { throw DeskError.denied }
                    var json = ReviewSample.json
                    if let fixtureDecision {
                        json = json.replacingOccurrences(of: "awaiting_approval", with: fixtureDecision == "approve" ? "succeeded" : "cancelled")
                    }
                    return Data(json.utf8)
                }
            }
            if url.path == "/api/assistant/chat", ProcessInfo.processInfo.arguments.contains("-fictional-connect") {
                let agent = ProcessInfo.processInfo.arguments.contains("-fictional-agent-review")
                if agent || fixtureConnected, ProcessInfo.processInfo.arguments.contains("-fictional-dialogue"),
                   let result = try dialogue.response(body: body, thread: query.first(where: { $0.name == "thread" })?.value, agent: agent) {
                    return result
                }
                if let body {
                    let object = try JSONSerialization.jsonObject(with: body) as? [String:Any]
                    guard !fixtureConnected, object?.count == 1,
                          object?["operation"] as? String == "connectIfMissing" else { throw DeskError.denied }
                    fixtureConnected = true
                    if ProcessInfo.processInfo.arguments.contains("-fictional-connection-race") {
                        throw DeskError.changed
                    }
                }
                var result = try JSONSerialization.jsonObject(with: Fixtures.response(url)) as! [String:Any]
                result["voiceConversation"] = agent || fixtureConnected
                result["voiceAgent"] = agent
                if agent || fixtureConnected { result["connection"] = ["mode":agent ? "direct" : "read","paused":false] as [String:Any] }
                else { result.removeValue(forKey: "connection") }
                return try JSONSerialization.data(withJSONObject: result)
            }
            guard body == nil else { throw DeskError.denied }
            return try Fixtures.response(url)
        }
        #endif
        let ticket = epoch
        guard let credential, let token = try Vault.read("session"), credential == token,
              await current() == token, ticket == epoch, !locked else { throw DeskError.signedOut }
        var req = URLRequest(url: url)
        req.setValue(String(decoding: token, as: UTF8.self), forHTTPHeaderField: "Cookie")
        req.setValue(NativePolicy.origin, forHTTPHeaderField: "Origin")
        if let body {
            req.httpMethod = "POST"
            req.httpBody = body
            req.setValue(upload == nil ? "application/json" : "application/octet-stream", forHTTPHeaderField: "Content-Type")
            if let upload {
                req.setValue(UUID().uuidString, forHTTPHeaderField: "Idempotency-Key")
                req.setValue(upload.addingPercentEncoding(withAllowedCharacters: .alphanumerics), forHTTPHeaderField: "X-File-Name")
            }
        }
        guard let (data, response) = try? await transport.data(for: req),
              let http = response as? HTTPURLResponse, http.url == url else { throw DeskError.unavailable }
        guard !locked else { throw DeskError.locked }
        guard await current() == token, ticket == epoch else {
            if ticket == epoch && credential == self.credential { invalidate() }
            throw DeskError.signedOut
        }
        switch http.statusCode {
        case 401:
            invalidate()
            needsSignIn()
            throw DeskError.signedOut
        case 403: throw DeskError.denied
        case 404: throw DeskError.incompatible
        case 409: throw DeskError.changed
        case 200..<300:
            guard binary || http.mimeType == "application/json" else { throw DeskError.incompatible }
            return data
        default: throw DeskError.unavailable
        }
    }
}
