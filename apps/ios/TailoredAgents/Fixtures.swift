#if DEBUG
import Foundation

enum Fixtures {
    static func response(_ url: URL) throws -> Data {
        let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let json: String
        switch url.path {
        case "/api/mobile/v1":
            switch q.first(where: { $0.name == "view" })?.value {
            case "profile":
                json = ProcessInfo.processInfo.arguments.contains("-fictional-owner")
                    ? #"{"id":"owner","name":"Taylor Owner","role":"owner","workspace":"demo","finance":true}"#
                    : #"{"id":"fictional","name":"Morgan Example","role":"member","workspace":"demo","finance":false}"#
            case "inbox":
                let row = #"{"id":"demo","title":"Northline Advisory","status":"needs_reply","preview":"Can we meet?","lastActivityAt":"2027-01-01","unread":true,"channels":["email"]}"#
                json = #"{"items":[\#(row)],"selected":\#(row),"timeline":[{"id":"message","channel":"email","text":"Thursday works for me.","createdAt":"2027-01-01","attachments":0}],"unavailable":[],"total":1,"pages":1}"#
            default:
                json = #"{"items":[{"id":"meeting","kind":"meeting","title":"Northline discovery","detail":"Consultation","path":"/dashboard/calendar"},{"id":"task","kind":"task","title":"Review proposal","detail":"Northline Advisory","path":"/dashboard"}],"unavailable":[]}"#
            }
        case "/api/assistant/work": json = #"{"work":[],"notifications":[]}"#
        case "/api/assistant/chat":
            json = !q.contains(where: { $0.name == "thread" }) ?
                #"{"configured":true,"viewer":false,"voiceConversation":true,"connection":{"mode":"review","paused":false},"threads":[{"id":"00000000-0000-4000-8000-000000000001","title":"Meeting brief"}],"turns":[],"hasMore":false,"historyLimited":false}"# :
                #"{"configured":true,"viewer":false,"voiceConversation":true,"connection":{"mode":"review","paused":false},"threads":[{"id":"00000000-0000-4000-8000-000000000001","title":"Meeting brief"}],"turns":[{"id":"one","user_message":"Prepare my agenda","assistant_message":"Discuss intake.","status":"completed"}],"hasMore":false,"historyLimited":false}"#
        case "/api/intelligence":
            json = #"{"count":1,"settings":{"minimum_score":80},"items":[{"id":"post","source_name":"Example Group","original_text":"Can someone help with intake?","qualification_status":"completed","status":"new","contact_blocked":false,"qualification":{"category":"ai_automation","title":"Intake automation","evidence":"help with intake"},"score":85,"receipts":[]}]}"#
        case "/api/assistant/documents": json = #"{"items":[]}"#
        case "/api/meetings": json = #"{"items":[],"page":1,"hasMore":false}"#
        default: throw DeskError.denied
        }
        return Data(json.utf8)
    }
}
// Simulate one queued request followed by one inline completion on the same
// authenticated thread. Reject unexpected operations, duplicate IDs and replays.
struct FixtureDialogue {
    private var thread: String?
    private var rows: [[String:String]] = []
    private var queued = false
    mutating func response(body: Data?, thread query: String?, agent: Bool = false) throws -> Data? {
        if let body {
            let fields = try JSONDecoder().decode([String:String].self, from: body)
            guard fields.count == 4, fields["operation"] == (agent ? "voiceAgent" : "voice"), !queued,
                  rows.count < (agent ? 1 : 2),
                  let chatID = fields["threadId"], UUID(uuidString: chatID) != nil, thread == nil || thread == chatID,
                  let id = fields["requestId"], UUID(uuidString: id) != nil, !rows.contains(where: { $0["id"] == id }),
                  let words = fields["message"], agent ? words.contains("sample email") :
                    (rows.isEmpty ? words.contains("Jeffrey") : words.contains("Thursday"))
            else { throw DeskError.denied }
            thread = chatID
            if agent {
                rows.append(["id": id, "user_message": words, "status": "waiting",
                             "waiting_action_id": ReviewSample.id, "assistant_message": "Please review the email."])
            } else {
                queued = rows.isEmpty
                rows.append(["id": id, "user_message": words, "status": queued ? "queued" : "completed",
                             "assistant_message": queued ? "" : "Unsent — Jeffrey, review Thursday at 3 Eastern."])
            }
        } else {
            guard let query, query == thread else { return nil }
            if queued {
                rows[0]["status"] = "completed"
                rows[0]["assistant_message"] = "Jeffrey, please review the sample Tuesday at 2 Eastern. Unsent."
                queued = false
            }
        }
        guard let thread else { throw DeskError.denied }
        let result: [String:Any] = ["threads":[["id":thread,"title":"Sample"]], "configured":true,
            "viewer":false, "voiceConversation":true, "hasMore":false, "historyLimited":false,
            "voiceAgent":agent, "connection":["paused":false,"mode":agent ? "direct" : "read"] as [String:Any], "turns":rows]
        return try JSONSerialization.data(withJSONObject: result)
    }
}
#endif
