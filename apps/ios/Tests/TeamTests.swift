import Foundation

enum TeamTests {
    static func receipts() {
        func receipt(_ channel: String, _ outcome: String) -> CommunicationReceipt {
            let row = #"{"id":"00000000-0000-4000-8000-00000000cafe","channel":"\#(channel)","outcome":"\#(outcome)","checked":"2027-01-02T11:00:00Z","canCheck":true}"#
            return try! JSONDecoder().decode(CommunicationReceipt.self, from: Data(row.utf8))
        }
        let accepted = receipt("Email", "Mail accepted · Delivery unconfirmed")
        precondition(accepted.matches(channel: "Email", query: " CAFE "))
        precondition(accepted.matches(channel: "", query: "unconfirmed"))
        precondition(!accepted.matches(channel: "Text", query: "") && !accepted.matches(channel: "", query: "Delivered"))
        for pending in [accepted, receipt("Text", "Text accepted · Delivery unconfirmed"),
                        receipt("Phone", "Call requested · Connection unconfirmed"),
                        receipt("Email", "Send unconfirmed · Do not resend"),
                        receipt("Text", "Outcome unconfirmed · Do not repeat"),
                        receipt("Phone", "Delivered"), receipt("Email", "Delivery failed"),
                        receipt("Text", "Needs your review"), receipt("Email", "Cancelled")] {
            precondition(!pending.confirmedDelivery && !pending.pendingEmail)
        }
        precondition(receipt("Email", "Delivered").confirmedDelivery && receipt("Text", "Delivered").confirmedDelivery)
        precondition(receipt("Email", "Needs your review").pendingEmail)
        print("Receipt reference, channel, recorded outcome and email review checks passed.")
    }

    static func run() {
        receipts()
        let employee = ReviewActor(user: "one", workspace: "demo", role: "member", epoch: UUID())
        let peer = QuestionOptions.Member(id: "two", name: "Teammate", email: "two@example.test")
        let file = QuestionOptions.Document(id: UUID().uuidString, name: "Agenda.txt", hash: String(repeating: "a", count: 64), revision: 1)
        let available = QuestionOptions(members: [peer], files: [file])
        let ask = PrivateSubmission(actor: employee, text: "  Please check the sample. ", member: peer, file: file)!
        let copy = try! JSONDecoder().decode(PrivateSubmission.self, from: JSONEncoder().encode(ask))
        let first = ask.payload(actor: employee, confirmed: true, options: available, current: nil)!
        let replay = copy.payload(actor: employee, confirmed: true, options: available, current: nil)!
        precondition(first.id == replay.id && first.recipient == "two" && first.question == "Please check the sample.")
        precondition(first.file?.hash == file.hash && first.file?.revision == 1)
        precondition(ask.payload(actor: employee, confirmed: false, options: available, current: nil) == nil)
        let changed = QuestionOptions.Document(id: file.id, name: file.name, hash: file.hash, revision: 2)
        for bad in [QuestionOptions(members: [], files: [file]), QuestionOptions(members: [peer], files: [changed]),
                    QuestionOptions(members: [.init(id: peer.id, name: peer.name, email: "new@example.test")], files: [file])] {
            precondition(copy.payload(actor: employee, confirmed: true, options: bad, current: nil) == nil)
        }
        for bad in [ReviewActor(user: "two", workspace: "demo", role: "member", epoch: UUID()),
                    ReviewActor(user: "one", workspace: "other", role: "member", epoch: UUID()),
                    ReviewActor(user: "one", workspace: "demo", role: "viewer", epoch: UUID())] {
            precondition(ask.payload(actor: bad, confirmed: true, options: available, current: nil) == nil)
        }
        precondition(PrivateSubmission(actor: employee, text: " ", member: peer) == nil)
        precondition(PrivateSubmission(actor: employee, text: String(repeating: "a", count: 2001), member: peer) == nil)
        let received = PrivateQuestion(id: ask.id, person: peer.name, question: ask.text, author: false,
                                       incoming: true, answers: [], file: nil)
        let answer = PrivateSubmission(actor: employee, text: "Reviewed.", reply: received)!
        precondition(answer.payload(actor: employee, confirmed: true, options: nil, current: received)?.questionId == received.id)
        precondition(answer.payload(actor: employee, confirmed: true, options: nil, current: nil) == nil)
        let row = PrivateQuestion(id: received.id, person: received.person, question: received.question, author: false,
                                  incoming: false, answers: [.init(id: answer.id, text: answer.text, mine: true)], file: nil)
        precondition(answer.confirmed(in: QuestionList(enabled: true, items: [row])))
        precondition(!answer.confirmed(in: QuestionList(enabled: false, items: [row])))
        precondition(!answer.confirmed(in: QuestionList(enabled: true, items: [received])))
        precondition(answer.payload(actor: employee, confirmed: true, options: nil, current: row) == nil)
        let data = try! JSONEncoder().encode(answer.payload(actor: employee, confirmed: true, options: nil, current: received)!)
        let keys = try! JSONDecoder().decode([String:String].self, from: data)
        precondition(keys == ["operation":"reply","id":answer.id,"questionId":ask.id,"answer":"Reviewed."])
        let url = "/dashboard/relationships/lead/" + ask.id
        func handoff(_ path: String) -> WorkHandoff {
            WorkHandoff(id: ask.id, direction: "incoming", status: "pending", person: peer.name, summary: "Check",
                        relationship: "Sample", dueAt: "2031-01-01", url: path, threadId: nil, outcome: nil)
        }
        precondition(handoff(url).open && handoff(url).record == url)
        precondition(handoff("https://example.test" + url).record == nil && handoff(url + "?redirect=bad").record == nil)
        print("Private audience, exact recipient, pinned revision, stable retry, reply and handoff checks passed.")
    }
}
