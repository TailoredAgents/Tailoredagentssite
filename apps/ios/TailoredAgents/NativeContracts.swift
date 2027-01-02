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

// Deliberately omit every optional capability. The server grants only its
// existing read-and-plan defaults after the signed-in employee confirms.
struct VisionConnectionRequest: Encodable {
    let operation = "connect"
    let mode = "read"
    let conversations = false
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
struct Review: Decodable {
    struct Envelope: Decodable {
        struct File: Decodable { let id, hash: String }
        let to, subject, text, mailboxId, replyMode: String?
        let cc, bcc: [String]?
        let attachments: [File]?
    }
    let id, tool, status, inputHash: String
    let stale, canApprove: Bool
    let input: Envelope?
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
    struct Meeting: Decodable, Identifiable { let id, title, status, created_at: String }
    let items: [Meeting]
}
