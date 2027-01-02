import Foundation

enum Desk: String, CaseIterable, Identifiable {
    case home = "Home", inbox = "Inbox", vision = "VISION", sales = "Sales", more = "More"
    var id: Self { self }
    var icon: String {
        switch self {
        case .home: "house"
        case .inbox: "envelope"
        case .vision: "diamond.circle"
        case .sales: "chart.xyaxis.line"
        case .more: "ellipsis"
        }
    }
}

enum NativePolicy {
    static let origin = "https://www.tailoredagents.com"
    static func session(_ cookies: [HTTPCookie], now: Date = Date()) -> HTTPCookie? {
        let matches = cookies.filter {
            $0.domain.lowercased() == "www.tailoredagents.com" && $0.path == "/" &&
            $0.isSecure && $0.isHTTPOnly && ($0.expiresDate ?? .distantFuture) > now &&
            $0.name == "__Secure-better-auth.session_token" && !$0.value.isEmpty
        }
        return matches.count == 1 ? matches[0] : nil
    }

    static func destination(_ path: String) -> URL? {
        guard let url = URL(string: origin + path), path.hasPrefix("/"),
              url.host == "www.tailoredagents.com", !path.contains(".."),
              !path.contains("\\"), !path.contains("%"), !path.contains("#"),
              url.path == "/dashboard" || url.path.hasPrefix("/dashboard/") || url.path == "/vision"
        else { return nil }
        return url
    }
}

struct Employee: Decodable {
    let id, name, role, workspace: String
    let finance: Bool
    var viewer: Bool { role == "viewer" }
}
struct Agenda: Decodable {
    struct Entry: Decodable, Identifiable {
        let id, title, detail, path, kind: String
        let due: String?
    }
    let items: [Entry]
    let unavailable: [String]
}
struct WorkFeed: Decodable {
    let handoffs: [WorkHandoff]?
    struct Job: Decodable, Identifiable {
        let id, title, threadId, status: String
        let reason, reviewUrl: String?
        let managed: Bool?
        struct Step: Decodable, Identifiable { let id, label, status: String }
        let plan: [Step]?
        var reviewID: String? {
            guard let reviewUrl, let url = PushPolicy.destination(reviewUrl),
                  let field = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first,
                  field.name == "action" else { return nil }
            return field.value
        }
    }
    struct Notice: Decodable, Identifiable {
        let id, title, url, createdAt: String
        let read, resolved: Bool
    }
    let work: [Job]
    let notifications: [Notice]
}
struct Chat: Decodable {
    let voiceConversation: Bool?
    // Expanded voice is opt-in per server response. Never infer it from a role
    // or a text grant, or retry a lost request through the other operation.
    let voiceAgent: Bool?
    var voiceOperation: String? {
        guard canTalk else { return nil }
        return voiceAgent == true ? "voiceAgent" : "voice"
    }
    var canTalk: Bool { voiceConversation == true && canSend }
    struct Thread: Decodable, Identifiable { let id, title: String }
    struct Connection: Decodable { let mode: String; let paused: Bool }
    struct Activity: Decodable { let label, status: String }
    struct Citation: Decodable { let quote: String; let url: String? }
    struct Brief: Decodable, Identifiable {
        let id, label, status: String
        let answer: String?
        let citations: [Citation]
    }
    struct Turn: Decodable, Identifiable {
        let id, user_message, status: String
        let assistant_message, waiting_action_id, blocked_reason: String?
        let activity: [Activity]?
        let citations: [Citation]?
        let managed: Bool?
    }
    struct Managed: Decodable { let meetingId: String }
    let analysisContext: Managed?
    let threads: [Thread]
    let turns: [Turn]
    let briefs: [Brief]?
    let connection: Connection?
    let configured, viewer, hasMore, historyLimited: Bool
    var busy: Bool { ["running","queued"].contains(turns.last?.status ?? "") }
    let monthlyLimit, monthlyUsed: Double?
    let uncapped: Bool?
    var canSend: Bool { chatBlock == nil }
    var canConnect: Bool { configured && !viewer && connection == nil && analysisContext == nil && turns.last?.managed != true }
    var budgetBlocked: Bool {
        guard uncapped != true, let limit = monthlyLimit else { return false }
        return limit <= 0 || (monthlyUsed ?? 0) >= limit
    }
    var chatBlock: String? {
        if viewer { return "Your workspace role allows viewing conversations only." }
        if !configured { return "Chat is turned off for this workspace. Check with your administrator." }
        if connection?.paused == true { return "Your Vision connection is paused. Check access with your administrator." }
        if analysisContext != nil || turns.last?.managed == true { return "This conversation uses a managed workflow. Open its details from the menu." }
        if connection == nil { return "Connect Vision on this iPhone" }
        if budgetBlocked { return "The workspace has no remaining Vision allowance. Check with your administrator." }
        if busy { return "Vision is working on your reply." }
        guard let last = turns.last else { return nil }
        switch last.status {
        case "completed","failed","interrupted": return nil
        case "waiting_input": return "Vision needs your answer to continue."
        case "paused": return "This task is paused."
        case "waiting": return "Review the pending action before continuing."
        case "outcome_unknown": return "The outcome is uncertain. Check activity before repeating this request."
        default: return "Check the task status in My Work."
        }
    }
    var canResume: Bool {
        !viewer && configured && connection?.paused == false && analysisContext == nil &&
            turns.last?.managed != true && ["waiting_input","paused"].contains(turns.last?.status ?? "") && !budgetBlocked
    }
}

// A distinct strict operation fails closed against older servers. Never fall
// back to the settings operation, which can replace background authority.
struct VisionConnectionRequest: Encodable {
    let operation = "connectIfMissing"
}

struct VisionContinuation: Encodable {
    let operation = "assignment"
    let action = "resume"
    let id, threadId, message: String
    init?(_ chat: Chat, thread: String, turn: String, answer: String) {
        let clean = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        guard chat.canResume, chat.turns.last?.id == turn, clean.utf16.count <= 2000,
              chat.turns.last?.status != "waiting_input" || !clean.isEmpty else { return nil }
        id = turn
        threadId = thread
        message = clean
    }
}
struct VisionDraft: Codable {
    let threadId: String
    var message = ""
    var fileIds: [String] = []
    var requestId: String?
    struct Submission: Encodable {
        let operation = "send"
        let threadId, message, requestId: String
        let fileIds: [String]
    }
    mutating func prepare() -> Submission? {
        let clean = message.trimmingCharacters(in: .whitespacesAndNewlines)
        guard requestId == nil, !clean.isEmpty, clean.utf16.count <= 8000,
              fileIds.count <= 5, UUID(uuidString: threadId) != nil else { return nil }
        let id = UUID().uuidString.lowercased()
        requestId = id
        return Submission(threadId: threadId, message: clean, requestId: id, fileIds: fileIds)
    }
    var pending: Submission? {
        guard let requestId else { return nil }
        return Submission(threadId: threadId, message: message.trimmingCharacters(in: .whitespacesAndNewlines),
                          requestId: requestId, fileIds: fileIds)
    }
    mutating func reconcile(_ state: Chat) {
        if let requestId, state.turns.contains(where: { $0.id == requestId }) {
            self = Self(threadId: threadId)
        }
    }
}
struct Documents: Decodable {
    struct File: Decodable, Identifiable { let id, name, status, url: String }
    let items: [File]
}
struct Conversations: Decodable {
    struct Summary: Decodable, Identifiable {
        let id, title, status, preview, lastActivityAt: String
        let ownerName, leadId: String?
        let unread: Bool
        let channels: [String]
    }
    struct Message: Decodable, Identifiable {
        let id, channel, text, createdAt: String
        let direction, subject, status: String?
        let attachments: Int
    }
    struct Draft: Decodable, Identifiable {
        let id, channel, to, text: String
        let subject: String?
    }
    let drafts: [Draft]?
    let items: [Summary]
    let selected: Summary?
    let timeline: [Message]
    let pages, total: Int
    let unavailable: [String]
}
struct SocialFeed: Decodable {
    struct Settings: Decodable { let minimum_score: Int }
    struct Receipt: Decodable { let kind, recorded: String }
    struct Assessment: Decodable { let title, category, evidence: String }
    struct Post: Decodable, Identifiable {
        let id, source_name, original_text, qualification_status, status: String
        let event_at, posted_at, alert_status: String?
        let contact_blocked, source_held, time_verified: Bool?
        let score: Int?
        let qualification: Assessment?
        let receipts: [Receipt]
    }
    struct Health: Decodable {
        struct Grok: Decodable { let delivered: Int }
        let grok: Grok?
    }
    let health: Health?
    let grokAccepted: Int?
    let settings: Settings
    let items: [Post]
    let count: Int
    var matches: [Post] {
        items.filter {
            $0.contact_blocked == false && $0.qualification_status == "completed" &&
            $0.qualification != nil && $0.qualification?.category != "irrelevant" &&
            ($0.score ?? -1) >= settings.minimum_score && ["new","reviewing"].contains($0.status)
        }
    }
}
struct MeetingList: Decodable {
    struct Meeting: Decodable, Identifiable {
        let id: UUID
        let title, status, created_at: String
        let error_code: String?
    }
    let items: [Meeting]
    let hasMore: Bool
    let page: Int
}

struct MeetingNotes: Decodable {
    struct Analysis: Decodable {
        struct Finding: Decodable {
            let category, detail, evidence, basis: String
            var label: String {
                switch basis {
                case "stated": evidence.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Unverified" : "Stated"
                case "suggestion": "Suggestion"
                default: "Unverified"
                }
            }
        }
        let summary: String
        let findings: [Finding]
    }
    let id: UUID
    let workspace_id, owner_user_id, owner_name, visibility: String
    let title, created_at, expires_at, status, review_notes: String
    let error_code: String?
    let findings: Analysis?

    // The authenticated GET checks active membership and visibility. Check the returned
    // identity and lifetime again before showing anything, including the title.
    var expiry: Date? {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return iso.date(from: expires_at) ?? ISO8601DateFormatter().date(from: expires_at)
    }
    func visible(requested: UUID, user: String, workspace: String, now: Date = Date()) -> Bool {
        guard id == requested, workspace_id == workspace, !workspace.isEmpty, !user.isEmpty,
              let expiry, expiry > now, status != "deleting", status != "deleted" else { return false }
        return visibility == "team" || (visibility == "private" && owner_user_id == user)
    }

    static func caution(_ error: String?) -> String? {
        switch error {
        case nil: nil
        case "partial_transcript": "Partial transcript. Findings cover only the speech that was recognized."
        case "no_speech": "No speech was recognized. Review the recording before relying on these notes."
        case "empty_audio": "Transcription needs review."
        default: "Processing needs review. Check the meeting in the dashboard for details."
        }
    }
}
