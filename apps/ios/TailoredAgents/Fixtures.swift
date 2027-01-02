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
#endif
