import Foundation

@main
enum PolicyTests {
    static func meetingChecks() {
        let id = UUID()
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let source = #"{"id":"\#(id)","title":"Demo","workspace_id":"alpha","visibility":"private","owner_user_id":"one","owner_name":"Sample","created_at":"2027-01-01T12:00:00Z","expires_at":"2030-01-01T00:00:00.000Z","status":"review","review_notes":"Check dates","error_code":"partial_transcript","findings":{"summary":"Draft","findings":[{"category":"commitment","detail":"A","basis":"stated","evidence":"Quote"},{"category":"tool","detail":"B","basis":"suggestion","evidence":""},{"category":"person","detail":"C","basis":"stated","evidence":" "}]}}"#
        func decode(_ text: String) -> MeetingNotes {
            try! JSONDecoder().decode(MeetingNotes.self, from: Data(text.utf8))
        }
        let item = decode(source)
        precondition(item.visible(requested: id, user: "one", workspace: "alpha", now: now))
        precondition(!item.visible(requested: id, user: "two", workspace: "alpha", now: now))
        precondition(!item.visible(requested: id, user: "one", workspace: "beta", now: now))
        precondition(!item.visible(requested: UUID(), user: "one", workspace: "alpha", now: now))
        precondition(!item.visible(requested: id, user: "one", workspace: "alpha", now: item.expiry!))
        for (key, value) in [("private","other"), ("review\"","deleted\""), ("2030-01-01","bad")] {
            let invalid = decode(source.replacingOccurrences(of: key, with: value))
            precondition(!invalid.visible(requested: id, user: "one", workspace: "alpha", now: now))
        }
        let team = decode(source.replacingOccurrences(of: "private", with: "team"))
        precondition(team.visible(requested: id, user: "two", workspace: "alpha", now: now))
        precondition(!team.visible(requested: id, user: "two", workspace: "beta", now: now))
        precondition(item.findings?.findings.map(\.label) == ["Stated","Suggestion","Unverified"])
        precondition(MeetingNotes.caution(item.error_code)?.contains("Partial transcript") == true)
        precondition(MeetingNotes.caution("no_speech") != nil && MeetingNotes.caution(nil) == nil)
        print("Meeting visibility, expiration and evidence checks passed.")
    }
    static func main() {
        try! liveChecks()
        meetingChecks()
        ReviewTests.run()
        TeamTests.run()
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
        // A valid dashboard sign-in is not necessarily an assistant grant.
        func chatState(_ fields: String, turns: String = "") -> Chat {
            let json = #"{"threads":[],"configured":true,"hasMore":false,"historyLimited":false,"turns":[\#(turns)],\#(fields)}"#
            return try! JSONDecoder().decode(Chat.self, from: Data(json.utf8))
        }
        let noGrant = chatState(#""viewer":false,"connection":null,"voiceConversation":false"#)
        precondition(noGrant.canConnect && !noGrant.canSend && !noGrant.canTalk)
        let grant = #""viewer":false,"connection":{"paused":false,"mode":"read"}"#
        let enabled = grant + #","voiceConversation":true"#
        let connection = try! JSONSerialization.jsonObject(with: JSONEncoder().encode(VisionConnectionRequest())) as! [String:Any]
        precondition(connection.count == 1 && connection["operation"] as? String == "connectIfMissing")
        precondition(chatState(enabled).canTalk && !chatState(enabled).canConnect)
        let agentEnabled = enabled + #","voiceAgent":true"#
        precondition(chatState(enabled).voiceOperation == "voice")
        precondition(chatState(agentEnabled).voiceOperation == "voiceAgent")
        precondition(chatState(grant + #","voiceAgent":true"#).voiceOperation == nil)
        precondition(chatState(agentEnabled, turns: #"{"id":"abc","user_message":"fictional","status":"waiting","waiting_action_id":"review"}"#).voiceOperation == nil)
        precondition(chatState(grant).canSend && !chatState(grant).canTalk)
        let denied = [
            chatState(#""viewer":true,"connection":null"#),
            chatState(enabled.replacingOccurrences(of: "false", with: "true")),
            chatState(enabled.replacingOccurrences(of: #""paused":false"#, with: #""paused":true"#)),
            chatState(enabled + #","analysisContext":{"meetingId":"sample"}"#),
            chatState(enabled + #","monthlyLimit":2,"monthlyUsed":2"#),
        ]
        precondition(denied.allSatisfy { $0.voiceOperation == nil && !$0.canTalk && !$0.canSend && !$0.canConnect && !$0.canResume })
        let question = chatState(enabled, turns: #"{"id":"q","user_message":"Sample","status":"waiting_input"}"#)
        precondition(question.canResume && !question.canTalk)
        precondition(VisionContinuation(question, thread: pushId, turn: "q", answer: " ") == nil)
        precondition(VisionContinuation(question, thread: pushId, turn: "other", answer: "Thursday") == nil)
        precondition(VisionContinuation(question, thread: pushId, turn: "q", answer: "Thursday")?.message == "Thursday")
        let silence = [Float](repeating: 0, count: 512)
        let pulse = (0..<512).map { Float(sin(Double($0) * 0.19) * 0.2) }
        precondition(silence.withUnsafeBufferPointer(VisionSignal.rms) == 0)
        let rms = pulse.withUnsafeBufferPointer(VisionSignal.rms)
        precondition(rms > 0.13 && rms < 0.15)
        var signal = VisionSignal()
        signal.update(rms: rms, duration: 0.05)
        let attack = signal.energy
        signal.update(rms: 0, duration: 0.05)
        precondition(attack > 0.6 && signal.energy < attack && signal.energy > 0.35)
        signal.update(rms: 0, duration: 1)
        precondition(signal.energy < 0.001)
        var gate = VoiceBoundary()
        precondition(gate.observe("", level: 0, elapsed: 12) == .pause)
        precondition(gate.observe("false positive", level: 0, elapsed: 0.2, final: true) == .pause)
        precondition(gate.observe("Jeffrey", level: attack, elapsed: 0.4) == .listen)
        precondition(gate.observe("Jeffrey", level: 0, elapsed: 1.1) == .listen)
        precondition(gate.observe("Jeffrey Thursday", level: 0, elapsed: 1.5) == .listen)
        precondition(gate.observe("Jeffrey Thursday", level: 0, elapsed: 2.7) == .submit)
        precondition(gate.observe("unfinished", level: attack, elapsed: 50) == .pause)
        var correction = VoiceBoundary()
        precondition(correction.observe("Move to", level: attack, elapsed: 0) == .listen)
        precondition(correction.observe("Move to", level: 0, elapsed: 0.85) == .listen)
        precondition(correction.observe("Move to Thursday", level: attack, elapsed: 0.9) == .listen)
        precondition(correction.observe("Move to Thursday at 3", level: 0, elapsed: 1.35) == .listen)
        precondition(correction.observe("Move to Thursday at 3", level: 0, elapsed: 1.8) == .listen)
        precondition(correction.observe("Move to Thursday at 3", level: 0, elapsed: 1.95) == .submit)
        precondition((0..<6).map(VoiceBoundary.pollDelay).reduce(0,+) == 6000)
        precondition(VoiceBoundary.pollDelay(6) == 2000)
        precondition(!state.canTalk)
        let intent = SpokenTurn(thread: pushId, request: sent.requestId)
        precondition(intent.response(in: state, threadID: pushId) == nil)
        let done = json.replacingOccurrences(of: #""status":"queued""#, with: #""status":"completed","assistant_message":"First answer""#)
        let answered = try! JSONDecoder().decode(Chat.self, from: Data(done.utf8))
        precondition(intent.response(in: answered, threadID: pushId) == "First answer")
        precondition(intent.response(in: answered, threadID: "another") == nil)
        draft.message = "And the second meeting?"
        let followUp = draft.prepare()!
        precondition(followUp.threadId == sent.threadId && followUp.requestId != sent.requestId)
        let second = SpokenTurn(thread: followUp.threadId, request: followUp.requestId)
        precondition(second.response(in: answered, threadID: pushId) == nil)
        let later = done.replacingOccurrences(of: sent.requestId, with: followUp.requestId)
            .replacingOccurrences(of: "First answer", with: "Next answer")
        let next = try! JSONDecoder().decode(Chat.self, from: Data(later.utf8))
        precondition(second.response(in: next, threadID: pushId) == "Next answer")
        precondition(intent.response(in: next, threadID: pushId) == nil)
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
