import Foundation

struct WorkHandoff: Decodable, Identifiable {
    let id, direction, status, person, summary, relationship, dueAt, url: String
    let threadId, outcome: String?
    var open: Bool { status == "pending" || status == "accepted" }
    var record: String? {
        let pieces = url.components(separatedBy: "/")
        guard pieces.count == 5, pieces[0].isEmpty, pieces[1] == "dashboard", pieces[2] == "relationships",
              !pieces[3].isEmpty, pieces[3].utf8.allSatisfy({ (97...122).contains($0) }),
              UUID(uuidString: pieces[4]) != nil else { return nil }
        return url
    }
}

struct QuestionList: Decodable {
    let enabled: Bool
    let items: [PrivateQuestion]
    func item(_ id: String) -> PrivateQuestion? { enabled ? items.first { $0.id == id } : nil }
}
struct PrivateQuestion: Decodable, Identifiable, Equatable {
    struct Answer: Decodable, Identifiable, Equatable { let id, text: String; let mine: Bool }
    struct File: Decodable, Equatable { let name: String; let revision: Int; let preview: Bool }
    let id, person, question: String
    let author, incoming: Bool
    let answers: [Answer]
    let file: File?
}
struct QuestionOptions: Decodable {
    struct Member: Codable, Identifiable, Equatable { let id, name, email: String }
    struct Document: Codable, Identifiable, Equatable { let id, name, hash: String; let revision: Int }
    let members: [Member]
    let files: [Document]
}

// A retry can only replay the original identifier, addressee, file version and text.
// The protected pending record contains no received message or assistant history.
struct PrivateSubmission: Codable, Identifiable, Equatable {
    struct Body: Encodable {
        struct Pin: Encodable { let id, hash: String; let revision: Int }
        let operation, id: String
        let recipient, question, questionId, answer: String?
        let file: Pin?
    }
    let id: String
    let author, workspace, role, text, person: String
    let member: QuestionOptions.Member?
    let file: QuestionOptions.Document?
    let replyTo, lastAnswer: String?
    var thread: String { replyTo ?? id }

    init?(actor: ReviewActor, text: String, member: QuestionOptions.Member? = nil,
          file: QuestionOptions.Document? = nil, reply: PrivateQuestion? = nil) {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard actor.eligible, !clean.isEmpty, clean.utf16.count <= 2000 else { return nil }
        if let member {
            guard reply == nil, !member.id.isEmpty, member.id != actor.user, !member.email.isEmpty else { return nil }
            if let file {
                guard UUID(uuidString: file.id) != nil, file.hash.count == 64, file.revision > 0 else { return nil }
            }
            person = member.name
        } else {
            guard let reply, UUID(uuidString: reply.id) != nil, file == nil else { return nil }
            person = reply.person
        }
        id = UUID().uuidString.lowercased()
        self.member = member
        self.file = file
        replyTo = reply?.id
        lastAnswer = reply?.answers.last?.id
        self.text = clean
        author = actor.user
        workspace = actor.workspace
        role = actor.role
    }

    func confirmed(in list: QuestionList) -> Bool {
        guard let row = list.item(thread) else { return false }
        if replyTo != nil {
            return row.answers.contains { $0.id == id && $0.mine && $0.text.utf8.elementsEqual(text.utf8) }
        }
        return row.author && row.question.utf8.elementsEqual(text.utf8) &&
            row.file?.revision == file?.revision && row.file?.name == file?.name
    }

    func payload(actor: ReviewActor, confirmed: Bool, options: QuestionOptions?, current: PrivateQuestion?) -> Body? {
        guard confirmed, actor.eligible, actor.user == author, actor.workspace == workspace,
              actor.role == role, UUID(uuidString: id) != nil, !text.isEmpty, text.utf16.count <= 2000 else { return nil }
        if let member {
            guard replyTo == nil, member.id != author, let options, options.members.contains(member),
                  file.map({ options.files.contains($0) }) ?? true else { return nil }
            return Body(operation: "ask", id: id, recipient: member.id, question: text, questionId: nil,
                        answer: nil, file: file.map { .init(id: $0.id, hash: $0.hash, revision: $0.revision) })
        }
        guard let current, current.id == replyTo, current.person == person, file == nil,
              lastAnswer == current.answers.last?.id, !current.answers.contains(where: { $0.id == id }) else { return nil }
        return Body(operation: "reply", id: id, recipient: nil, question: nil, questionId: current.id, answer: text, file: nil)
    }
}

// The feed contains action references and recorded outcomes, never a recipient
// or a thread. Only an exact pending email can lead to a separate fresh review.
struct CommunicationReceipt: Decodable, Identifiable {
    let id: UUID
    let channel, outcome, checked: String
    var reference: String { id.uuidString.lowercased() }
    var confirmedDelivery: Bool {
        (channel == "Email" || channel == "Text") && outcome == "Delivered"
    }
    var pendingEmail: Bool { channel == "Email" && outcome == "Needs your review" }

    func matches(channel filter: String, query: String) -> Bool {
        let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
        return (filter.isEmpty || channel == filter) &&
            (text.isEmpty || reference.localizedCaseInsensitiveContains(text) ||
             outcome.localizedCaseInsensitiveContains(text))
    }
}
