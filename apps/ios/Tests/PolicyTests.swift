import Foundation

@main
enum PolicyTests {
    static func main() {
        precondition(AppTab.allCases.first == .dashboard && AppTab.dashboard.rawValue == 0)
        precondition(AppTab.dashboard.title == "Vision")
        precondition(AppTab.dashboard.homeURL.absoluteString == "https://www.tailoredagents.com/vision")
        precondition(AppPolicy.tab(for: AppTab.dashboard.homeURL) == .dashboard)
        let destinations: [(String, AppTab, AppDestination)] = [
            ("https://mail.tailoredagents.com/inbox", .mail, .tab(.mail)),
            ("https://www.tailoredagents.com/dashboard?site=123", .mail, .tab(.dashboard)),
            ("https://tailoredagents.com/dashboard", .mail, .tab(.dashboard)),
            ("https://MAIL.tailoredagents.com:443/mail/123", .dashboard, .tab(.mail)),
            ("https://www.tailoredagents.com/api/integrations/search-console/connect?site=123", .dashboard, .googleConnection),
            ("https://mail.tailoredagents.com.evil.example/inbox", .mail, .browser),
            ("https://tailoredagents.com@evil.example/", .mail, .blocked),
            ("https://evil.example@mail.tailoredagents.com/", .mail, .blocked),
            ("http://mail.tailoredagents.com/inbox", .mail, .blocked),
            ("https://mail.tailoredagents.com:8443/inbox", .mail, .blocked),
            ("https://accounts.google.com/", .dashboard, .browser),
            ("mailto:person@example.com?subject=Hello", .mail, .browser),
            ("tel:+15551234567", .dashboard, .browser),
            ("sms:+15551234567", .dashboard, .browser),
            ("file:///private/test.txt", .mail, .blocked),
            ("javascript:alert(1)", .mail, .blocked),
            ("data:text/html,hello", .mail, .blocked),
            ("about:blank", .mail, .blocked),
            ("customapp://anything", .mail, .blocked),
            ("blob:https://mail.tailoredagents.com/123", .mail, .attachment),
            ("blob:https://www.tailoredagents.com/123", .dashboard, .attachment),
            ("blob:https://evil.example/123", .mail, .blocked),
            ("blob:https://mail.tailoredagents.com/123", .dashboard, .blocked),
        ]
        for (raw, source, expected) in destinations {
            precondition(AppPolicy.destination(for: URL(string: raw)!, source: source) == expected, "Navigation: \(raw)")
        }
        precondition(AppPolicy.allowsSubframe(URL(string: "about:srcdoc")!))
        precondition(AppPolicy.allowsSubframe(URL(string: "about:blank")!))
        precondition(!AppPolicy.allowsSubframe(URL(string: "https://evil.example/")!))
        precondition(AppPolicy.shouldDownload(mimeType: "application/pdf", disposition: nil, isMainFrame: true))
        precondition(AppPolicy.shouldDownload(mimeType: "text/html", disposition: "attachment; filename=file.html", isMainFrame: true))
        precondition(!AppPolicy.shouldDownload(mimeType: "text/html", disposition: nil, isMainFrame: true))
        precondition(!AppPolicy.shouldDownload(mimeType: "image/png", disposition: nil, isMainFrame: false))
        let filenames = [("../../secret.txt", "secret.txt"), ("C:\\temp\\report.pdf", "report.pdf"),
                         (".", "Attachment"), ("..", "Attachment"), ("", "Attachment"),
                         ("invoice\u{0}.pdf", "invoice.pdf"), ("team photo.jpg", "team photo.jpg")]
        for (input, expected) in filenames {
            precondition(AppPolicy.downloadFilename(input) == expected, "Filename: \(input)")
        }
        precondition(AppPolicy.downloadFilename(String(repeating: "📧", count: 200)).utf8.count <= 200)
        let pushId = "00000000-0000-4000-8000-000000000001"
        precondition(PushPolicy.destination("/dashboard/assistant") != nil)
        precondition(PushPolicy.destination("/dashboard/assistant?thread=" + pushId)?.absoluteString ==
                     "https://www.tailoredagents.com/vision?thread=" + pushId)
        precondition(PushPolicy.destination("/dashboard/assistant?action=" + pushId)?.absoluteString ==
                     "https://www.tailoredagents.com/vision?action=" + pushId)
        for path in ["//evil.example/dashboard/assistant", "https://evil.example/dashboard/assistant", "/api/assistant/push", "/dashboard/assistant?action=bad", "/dashboard/assistant?thread=" + pushId + "&action=" + pushId, "/dashboard/assistant#other", "/dashboard/assistant?next=https://evil.example"] {
            precondition(PushPolicy.destination(path) == nil, "Push destination: " + path)
        }
        precondition(Desk.allCases.map(\.rawValue) == ["Home","Inbox","VISION","Sales","More"])
        precondition(NativePolicy.destination("/dashboard/calendar") != nil)
        for bad in ["//example.org","/api/assistant/chat","/dashboard/../api/auth","/dashboard/%2e%2e"] {
            precondition(NativePolicy.destination(bad) == nil)
        }
        let base: [HTTPCookiePropertyKey: Any] = [.domain: "www.tailoredagents.com", .path: "/",
            .secure: "TRUE", .name: "__Secure-better-auth.session_token", .value: "fictional",
            HTTPCookiePropertyKey("HttpOnly"): "TRUE"]
        let valid = HTTPCookie.cookies(withResponseHeaderFields: [
            "Set-Cookie": "__Secure-better-auth.session_token=fictional; Path=/; Secure; HttpOnly; SameSite=Lax"
        ], for: AppTab.dashboard.homeURL).first!
        precondition(NativePolicy.session([valid]) != nil)
        for (field, value): (HTTPCookiePropertyKey, String) in [(.domain, "mail.tailoredagents.com"),
            (.domain, ".tailoredagents.com"), (.path, "/dashboard"), (.name, "another")] {
            var altered = base
            altered[field] = value
            precondition(NativePolicy.session([HTTPCookie(properties: altered)!]) == nil)
        }
        precondition(NativePolicy.session([valid, valid]) == nil)
        var draft = VisionDraft(threadId: pushId)
        precondition(draft.prepare() == nil)
        draft.message = "Review fictional agenda"
        let sent = draft.prepare()!
        precondition(draft.prepare() == nil)
        let restored = try! JSONDecoder().decode(VisionDraft.self, from: JSONEncoder().encode(draft))
        precondition(restored.pending?.requestId == sent.requestId && restored.pending?.message == sent.message)
        let json = #"{"threads":[],"turns":[{"id":"\#(sent.requestId)","user_message":"Review fictional agenda","status":"queued"}],"configured":true,"viewer":false,"hasMore":false,"historyLimited":false}"#
        let state = try! JSONDecoder().decode(Chat.self, from: Data(json.utf8))
        draft.reconcile(state)
        precondition(draft.message.isEmpty && draft.requestId == nil && state.busy && !state.canSend)
        let rows = ["false", "true", "null"].map { blocked in
            #"{"id":"\#(blocked)","source_name":"Example","status":"new","original_text":"Example","contact_blocked":\#(blocked),"score":90,"qualification_status":"completed","qualification":{"category":"software_integration","evidence":"Example","title":"Test"},"receipts":[]}"#
        }.joined(separator: ",")
        let feed = #"{"settings":{"minimum_score":90},"count":3,"items":[\#(rows)]}"#
        let matches = try! JSONDecoder().decode(SocialFeed.self, from: Data(feed.utf8)).matches
        precondition(matches.map(\.id) == ["false"])
        print("Native navigation and interrupted submission checks passed.")
        print("Passed \(destinations.count + filenames.count + 22) navigation, download, and filename checks.")
    }
}
