import Foundation

enum ReviewTests {
    static func run() {
        func decode(_ raw: String) -> Review {
            try! JSONDecoder().decode(Review.self, from: Data(raw.utf8))
        }
        let original = ReviewSample.json
        let shown = decode(original)
        let id = ReviewSample.id
        let user = ReviewActor(user: "example", workspace: "demo", role: "member", epoch: UUID())
        func decision(_ fresh: Review, as actor: ReviewActor? = nil, confirm: Bool = true,
                      choice: ReviewDecision.Choice = .approve) -> ReviewDecision? {
            ReviewDecision(choice, id: id, shown: shown, fresh: fresh, actor: user,
                           current: actor ?? user, confirmed: confirm)
        }
        precondition(shown.exactEmail?.envelope?.attachments.first?.name == "Sample.csv")
        precondition(shown.available(id))
        precondition(!shown.available(UUID().uuidString))
        precondition(!shown.available(id, now: .distantFuture))
        precondition(decision(shown, confirm: false) == nil)
        for choice in [ReviewDecision.Choice.approve, .reject] {
            let data = try! JSONEncoder().encode(decision(shown, choice: choice)!)
            let payload = try! JSONDecoder().decode([String:String].self, from: data)
            precondition(payload == ["operation":choice.rawValue, "id":id, "inputHash":ReviewSample.version])
        }
        for actor in [
            ReviewActor(user: "other", workspace: "demo", role: user.role, epoch: user.epoch),
            ReviewActor(user: user.user, workspace: "other", role: user.role, epoch: user.epoch),
            ReviewActor(user: user.user, workspace: "demo", role: "viewer", epoch: user.epoch),
            ReviewActor(user: user.user, workspace: "demo", role: user.role, epoch: UUID())
        ] { precondition(decision(shown, as: actor) == nil) }
        for (from,to) in [
            ("sales@example.test","different@example.test"), ("guest@example.test","changed@example.test"),
            ("archive@example.test","other@example.test"), ("team@example.test","cc@example.test"),
            ("Sample.csv","Other.csv"), ("Sample review","New subject"), ("Fictional meeting details.","Changed"),
            (ReviewSample.version,String(repeating: "c", count: 64)), (#""bytes":21"#,#""bytes":20"#)
        ] {
            let next = decode(original.replacingOccurrences(of: from, with: to))
            precondition(decision(next) == nil && decision(next, choice: .reject) == nil)
        }
        for (from,to) in [
            (#""stale":false"#,#""stale":true"#), (#""canApprove":true"#,#""canApprove":false"#),
            (#""managedReply":false"#,#""managedReply":true"#), (#""canSend":true"#,#""canSend":false"#),
            ("send_email","another_tool"), ("awaiting_approval","outcome_unknown"), ("awaiting_approval","running"),
            ("awaiting_approval","cancelled"), ("awaiting_approval","succeeded"), ("2099-01","2001-01"),
            (#""mailboxId":"sales""#,#""mailboxId":"other""#), ("archive@example.test","guest@example.test"),
            (#""to":["guest@example.test"]"#,#""to":["other@example.test"]"#),
            (#""bytes":21"#,#""bytes":5000001"#), ("Sample.csv",""), (ReviewSample.version,"short")
        ] {
            let next = decode(original.replacingOccurrences(of: from, with: to))
            precondition(!next.available(id) && decision(next) == nil)
        }
        let file = String(repeating: "a", count: 64)
        var changed = original
        changed.replaceSubrange(changed.range(of: file)!, with: String(repeating: "c", count: 64))
        precondition(decode(changed).exactEmail == nil)
        let sent = original.replacingOccurrences(of: "awaiting_approval", with: "succeeded")
        precondition(decode(sent).outcome == "Delivery unconfirmed")
        for (result, label) in [("pending","Mail accepted · Delivery unconfirmed"), ("delivered","Delivered"), ("bounced","Delivery failed")] {
            let record = sent.replacingOccurrences(of: #""stale":false"#, with: #""stale":false,"result":{"state":"accepted","delivery":"\#(result)"}"#)
            precondition(decode(record).outcome == label)
        }
        print("Verified exact review content, consent, identity, proposal version and delivery labels.")
    }
}
