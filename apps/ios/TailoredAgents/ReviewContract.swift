import Foundation

// The server supplies the signed-in employee's exact proposal. Review context
// is independent of the input and can change even when inputHash is unchanged.
struct Review: Decodable, Equatable {
    struct File: Decodable, Equatable, Identifiable {
        let id, hash: String
        let name, mime: String?
        let bytes: Int?
    }
    struct Input: Decodable, Equatable {
        let mailboxId, requestId, to, subject, text, replyMode: String
        let threadId, replyToMessageId, threadRevision: String?
        let cc, bcc: [String]
        let attachments: [File]
    }
    struct Sender: Decodable, Equatable {
        let id, email: String
        let canSend: Bool
    }
    struct Envelope: Decodable, Equatable {
        let to, cc, bcc: [String]
        let replyMode: String
        let threadRevision: String?
        let attachments: [File]
    }
    struct Email: Decodable, Equatable {
        let sender: Sender
        let subject, text: String
        let recipient, threadId, replyToMessageId, draftVersion: String?
        let envelope: Envelope?
    }
    struct Context: Decodable, Equatable { let email: Email? }
    struct Receipt: Decodable, Equatable { let state, sendState, delivery: String? }
    let id, tool, status, inputHash, expiresAt: String
    let stale, canApprove: Bool
    let managedReply: Bool?
    let input: Input?
    let review: Context?
    let result: Receipt?

    enum CodingKeys: CodingKey { case id, tool, status, inputHash, expiresAt, stale, canApprove, managedReply, input, review, result }
    init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        id = try box.decode(String.self, forKey: .id)
        tool = try box.decode(String.self, forKey: .tool)
        status = try box.decode(String.self, forKey: .status)
        inputHash = try box.decode(String.self, forKey: .inputHash)
        expiresAt = try box.decode(String.self, forKey: .expiresAt)
        stale = try box.decode(Bool.self, forKey: .stale)
        canApprove = try box.decode(Bool.self, forKey: .canApprove)
        managedReply = try box.decodeIfPresent(Bool.self, forKey: .managedReply)
        // Non-email actions have unrelated shapes. Preserve their review link.
        input = tool == "send_email" ? try? box.decode(Input.self, forKey: .input) : nil
        review = tool == "send_email" ? try? box.decode(Context.self, forKey: .review) : nil
        result = try? box.decode(Receipt.self, forKey: .result)
    }

    private static func digest(_ s: String) -> Bool {
        s.utf8.count == 64 && s.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
    }
    private static func address(_ s: String) -> Bool {
        s.utf8.count <= 254 && s.split(separator: "@", omittingEmptySubsequences: false).count == 2 &&
        !s.hasPrefix("@") && !s.hasSuffix("@") && s.utf8.allSatisfy { (33...126).contains($0) && $0 != 44 }
    }
    var expiration: Date? {
        let format = ISO8601DateFormatter()
        format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return format.date(from: expiresAt) ?? ISO8601DateFormatter().date(from: expiresAt)
    }
    var exactEmail: Email? {
        guard tool == "send_email", let input, let email = review?.email,
              UUID(uuidString: id) != nil, UUID(uuidString: input.requestId) != nil,
              Self.digest(inputHash), !input.mailboxId.isEmpty, input.mailboxId == email.sender.id,
              Self.address(email.sender.email), !email.subject.isEmpty, !email.text.isEmpty,
              input.subject.utf8.elementsEqual(email.subject.utf8), input.text.utf8.elementsEqual(email.text.utf8),
              email.threadId == input.threadId, email.replyToMessageId == input.replyToMessageId else { return nil }
        let to = input.to.components(separatedBy: ", ")
        let all = to + input.cc + input.bcc
        guard all.count <= 20, all.allSatisfy(Self.address), Set(all.map { $0.lowercased() }).count == all.count else { return nil }
        switch input.replyMode {
        case "new":
            guard input.threadId == nil, input.replyToMessageId == nil, input.threadRevision == nil, email.draftVersion == nil else { return nil }
        case "reply", "reply_all":
            guard input.threadId?.isEmpty == false, input.replyToMessageId?.isEmpty == false,
                  Self.digest(input.threadRevision ?? "") else { return nil }
        default: return nil
        }
        if let envelope = email.envelope {
            guard email.recipient == nil, envelope.to == to, envelope.cc == input.cc, envelope.bcc == input.bcc,
                  input.replyMode == envelope.replyMode, input.threadRevision == envelope.threadRevision,
                  input.attachments.count <= 5, input.attachments.count == envelope.attachments.count,
                  Set(input.attachments.map(\.id)).count == input.attachments.count else { return nil }
            var total = 0
            for (expected, file) in zip(input.attachments, envelope.attachments) {
                guard expected.id == file.id, UUID(uuidString: file.id) != nil, Self.digest(file.hash),
                      expected.hash == file.hash, file.name?.isEmpty == false, file.mime?.isEmpty == false,
                      let bytes = file.bytes, (1...5_000_000).contains(bytes) else { return nil }
                total += bytes
            }
            guard total <= 5_000_000 else { return nil }
        } else {
            guard input.replyMode == "new", email.recipient == input.to, all.count == 1,
                  input.attachments.isEmpty else { return nil }
        }
        return email
    }

    var outcome: String {
        switch status {
        case "awaiting_approval": return stale ? "Out of date" : "Needs your review"
        case "cancelled": return "Proposal cancelled"
        case "running", "outcome_unknown": return "Outcome unconfirmed. Do not repeat this action."
        case "succeeded" where tool == "send_email":
            if (result?.state ?? result?.sendState) == "accepted" {
                if result?.delivery == "delivered" { return "Delivered" }
                if ["failed","bounced"].contains(result?.delivery ?? "") { return "Delivery failed" }
                return "Mail accepted · Delivery unconfirmed"
            }
            return "Delivery unconfirmed"
        default: return status.replacingOccurrences(of: "_", with: " ").capitalized
        }
    }

    func available(_ expectedID: String, now: Date = Date()) -> Bool {
        id == expectedID && status == "awaiting_approval" && !stale && canApprove && managedReply == false &&
        (expiration ?? .distantPast) > now && exactEmail?.sender.canSend == true
    }
}

struct ReviewActor: Equatable {
    let user, workspace, role: String
    let epoch: UUID
    var eligible: Bool { !user.isEmpty && !workspace.isEmpty && !role.isEmpty && role != "viewer" }
}

struct ReviewDecision: Encodable {
    enum Choice: String, Encodable, Identifiable {
        case approve, reject
        var id: String { rawValue }
    }
    let operation: Choice
    let id, inputHash: String

    init?(_ choice: Choice, id: String, shown: Review, fresh: Review,
          actor: ReviewActor, current: ReviewActor, confirmed: Bool, now: Date = Date()) {
        guard actor.eligible, actor == current, confirmed, shown == fresh,
              fresh.available(id, now: now) else { return nil }
        self.operation = choice
        self.id = id
        inputHash = shown.inputHash
    }
}

#if DEBUG
enum ReviewSample {
    static let id = "00000000-0000-4000-8000-000000000007"
    static let version = String(repeating: "b", count: 64)
    static let json = #"""
    {
      "managedReply":false,"id":"\#(id)","tool":"send_email","status":"awaiting_approval",
      "inputHash":"\#(version)","stale":false,"canApprove":true,"expiresAt":"2099-01-01T12:00:00.000Z",
      "input":{"to":"guest@example.test","cc":["team@example.test"],"bcc":["archive@example.test"],
        "mailboxId":"sales","subject":"Sample review","text":"Fictional meeting details.",
        "requestId":"00000000-0000-4000-8000-000000000008","replyMode":"new",
        "attachments":[{"id":"00000000-0000-4000-8000-000000000009","hash":"\#(String(repeating:"a",count:64))"}]},
      "review":{"email":{"sender":{"id":"sales","email":"sales@example.test","canSend":true},
        "subject":"Sample review","text":"Fictional meeting details.",
        "envelope":{"to":["guest@example.test"],"cc":["team@example.test"],"bcc":["archive@example.test"],
          "replyMode":"new","attachments":[{"id":"00000000-0000-4000-8000-000000000009","hash":"\#(String(repeating:"a",count:64))",
          "name":"Sample.csv","mime":"text/csv","bytes":21}]}}}
    }
    """#
}
#endif
