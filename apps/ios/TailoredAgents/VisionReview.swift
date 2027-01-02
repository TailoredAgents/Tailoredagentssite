import SwiftUI
import CryptoKit
import QuickLook

struct VisionReview: View {
    let id: String
    @EnvironmentObject private var session: NativeSession
    @State private var foreground = false
    @State private var shown: Review?
    @State private var actor: ReviewActor?
    @State private var origin: Desk?
    @State private var ticket = UUID()
    @State private var busy = false
    @State private var checked = false
    @State private var question: ReviewDecision.Choice?
    @State private var issue: String?
    @State private var preview: URL?
    @State private var fileURL: URL?

    private let path = "/api/assistant/reviews"
    private var active: Bool {
        origin == session.tab && !session.locked && !session.inFullView && foreground
    }
    private var localActor: ReviewActor? {
        guard let p = session.person else { return nil }
        return ReviewActor(user: p.id, workspace: p.workspace, role: p.role, epoch: session.epoch)
    }
    private var canSubmit: Bool {
        #if DEBUG
        if session.preview { return ProcessInfo.processInfo.arguments.contains("-fictional-review") }
        #endif
        return !session.preview
    }

    var body: some View {
        ScrollViewReader { proxy in
            reviewPage
                .onChange(of: shown?.status) { _, _ in proxy.scrollTo("review-top", anchor: .top) }
                .onChange(of: issue) { _, _ in proxy.scrollTo("review-top", anchor: .top) }
        }
        .onAppear {
            foreground = UIApplication.shared.applicationState == .active
            origin = session.tab
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            foreground = false
            clear()
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in
            foreground = true
        }
        .onChange(of: active) { _, visible in
            if visible { Task { await load() } } else { clear() }
        }
        .onChange(of: session.epoch) { _, _ in clear() }
        .onDisappear { origin = nil; clear() }
        .quickLookPreview($preview)
        .onChange(of: preview) { _, value in if value == nil { removePreview() } }
    }

    private var reviewPage: some View {
        DeskPage(title: "Review") {
            Color.clear.frame(height: 1).id("review-top")
            if busy { ProgressView("Checking this version…") }
            if let issue { Text(issue).foregroundStyle(Ink.amber).accessibilityAddTraits(.isHeader) }
            if let value = shown, actor == localActor, active {
                Text(value.outcome).font(.headline)
                if let email = value.exactEmail {
                    message(value, email)
                    decisions(value)
                } else {
                    Text(value.tool.readable).font(.headline)
                    Text("This action needs its original review screen. Check the current details before deciding.")
                    fallback
                }
            } else if !busy, issue != nil, UUID(uuidString: id) != nil, !session.submittedReview(id) {
                fallback
            }
            Button("Refresh review", systemImage: "arrow.clockwise") {
                Task { await load() }
            }.frame(minHeight: 44).disabled(busy)
        }
        .confirmationDialog(question == .approve ? "Send this exact email?" : "Cancel this proposal?",
                            isPresented: Binding(get: { question != nil }, set: { if !$0 { question = nil } }),
                            titleVisibility: .visible, presenting: question) { choice in
            Button(choice == .approve ? "Send email" : "Cancel proposal", role: .destructive) {
                guard let shown, let actor, checked else { return }
                let attempt = ticket
                Task { await decide(choice, shown, actor, attempt) }
            }
            Button("Keep reviewing", role: .cancel) {}
        } message: { choice in
            if let mail = shown?.exactEmail {
                if choice == .approve {
                    Text("From \(mail.sender.email)\nTo \(shown?.input?.to ?? "")\nCc \(addresses(mail.envelope?.cc))\nBcc \(addresses(mail.envelope?.bcc))\n\(mail.subject)\n\(mail.envelope?.attachments.count ?? 0) attachments. This sends externally and may resume Vision’s work.")
                } else {
                    Text("Cancel “\(mail.subject)” without sending it. Vision may resume work with this decision.")
                }
            }
        }
    }

    private var fallback: some View {
        Jump(title: "Review options on the web", path: "/vision?action=" + id)
    }

    private func addresses(_ list: [String]?) -> String {
        guard let list, !list.isEmpty else { return "None" }
        return list.joined(separator: ", ")
    }

    private func field(_ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.caption.bold()).foregroundStyle(.secondary)
            Text(verbatim: text).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
        }.accessibilityElement(children: .contain)
    }

    @ViewBuilder private func message(_ value: Review, _ email: Review.Email) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(value.input?.replyMode == "new" ? "New email" : value.input?.replyMode == "reply_all" ? "Reply all" : "Reply").font(.headline)
            field("From", email.sender.email)
            field("To", value.input?.to ?? "")
            field("Cc", addresses(email.envelope?.cc))
            field("Bcc", addresses(email.envelope?.bcc))
        }.panel()
        VStack(alignment: .leading, spacing: 14) {
            field("Subject", email.subject)
            Divider()
            field("Message", email.text)
        }.panel()
        if let files = email.envelope?.attachments, !files.isEmpty {
            Text("Attachments leave the workspace when sent.").font(.subheadline).foregroundStyle(Ink.amber)
            ForEach(files) { file in
                VStack(alignment: .leading, spacing: 8) {
                    field("Attachment", file.name ?? "")
                    Text("\(file.bytes ?? 0) bytes · \(file.mime ?? "")").font(.caption)
                    field("SHA-256", file.hash).font(.caption.monospaced())
                    Button("Preview file", systemImage: "doc.text.magnifyingglass") {
                        Task { await open(file) }
                    }.frame(minHeight: 44).disabled(busy || value.stale)
                }.panel()
            }
        } else { Text("No attachments").foregroundStyle(.secondary) }
        VStack(alignment: .leading, spacing: 10) {
            field("Proposal version", value.inputHash)
            if let revision = email.draftVersion { field("Draft version", revision) }
            if let messageID = email.replyToMessageId { field("In reply to", messageID) }
            if let thread = email.threadId { field("Thread", thread) }
            if let revision = email.envelope?.threadRevision { field("Thread version", revision) }
        }.font(.caption.monospaced())
        if value.status == "awaiting_approval" { Text("Expires \(value.expiresAt.when)").font(.subheadline) }
    }

    @ViewBuilder private func decisions(_ value: Review) -> some View {
        if value.status == "awaiting_approval" {
            if session.submittedReview(id) {
                if issue == nil { Text("Decision unconfirmed. Refresh to check the outcome. Don’t submit it again.").foregroundStyle(Ink.amber) }
            } else if value.available(id), actor?.eligible == true, canSubmit {
                VStack(alignment: .leading, spacing: 14) {
                    Button { checked.toggle() } label: {
                        Label("I reviewed the sender, recipients, message and files.",
                              systemImage: checked ? "checkmark.square.fill" : "square")
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityValue(checked ? "Checked" : "Unchecked")
                    .accessibilityIdentifier("review-consent")
                    Button("Approve and send email") { question = .approve }
                        .buttonStyle(.borderedProminent).controlSize(.large).disabled(!checked)
                    Button("Reject proposal", role: .destructive) { question = .reject }
                        .frame(minHeight: 44).disabled(!checked)
                    Jump(title: "Edit on the web", path: "/vision?action=" + id)
                }.disabled(busy)
            } else {
                Text("This version can’t be approved here. Refresh to check access and any changes.")
                fallback
            }
        } else if ["outcome_unknown","running","succeeded","failed"].contains(value.status) {
            Jump(title: "Check delivery on the web", path: "/vision?action=" + id)
        }
    }

    private func removePreview() {
        if let fileURL { AttachmentStore.remove(fileURL) }
        fileURL = nil
    }
    private func clear() {
        ticket = UUID()
        checked = false
        busy = false
        question = nil
        issue = nil
        actor = nil
        shown = nil
        preview = nil
        removePreview()
    }
    private func latest() async throws -> Review {
        let value: Review = try await session.get(path, query: [.init(name: "id", value: id)])
        guard value.id == id else { throw DeskError.changed }
        return value
    }
    private func valid(_ t: UUID, _ user: ReviewActor) -> Bool {
        active && t == ticket && user == localActor && !Task.isCancelled && UIApplication.shared.applicationState == .active
    }
    private func load() async {
        guard active, !busy, let user = localActor, UUID(uuidString: id) != nil else { return }
        clear()
        let t = ticket
        busy = true
        defer { if t == ticket { busy = false } }
        do {
            let value = try await latest()
            guard valid(t, user) else { return }
            shown = value
            actor = user
        } catch {
            if valid(t, user) { issue = "Review unavailable. Refresh before taking action." }
        }
    }
    private func decide(_ choice: ReviewDecision.Choice, _ original: Review, _ user: ReviewActor, _ t: UUID) async {
        guard valid(t, user), checked, !busy, canSubmit, original == shown, !session.submittedReview(id) else { return }
        busy = true
        checked = false
        issue = nil
        defer { if t == ticket { busy = false } }
        do {
            let fresh = try await latest()
            guard valid(t, user) else { return }
            let employee: Employee = try await session.get("/api/mobile/v1?view=profile")
            guard valid(t, user) else { return }
            let now = ReviewActor(user: employee.id, workspace: employee.workspace, role: employee.role, epoch: session.epoch)
            guard now == user else {
                clear()
                await session.activate()
                return
            }
            guard let request = ReviewDecision(choice, id: id, shown: original, fresh: fresh, actor: user,
                                               current: now, confirmed: true) else {
                shown = fresh
                issue = "This review changed. Check the latest details before deciding."
                return
            }
            let body = try JSONEncoder().encode(request)
            guard valid(t, user), session.beginReview(id) else { return }
            let data = try await session.request(path, body: body)
            guard valid(t, user) else { return }
            let response = try JSONDecoder().decode(Review.self, from: data)
            guard response.id == id, response.inputHash == original.inputHash, response.tool == original.tool,
                  response.exactEmail == original.exactEmail else { throw DeskError.changed }
            shown = response
        } catch {
            guard valid(t, user) else { return }
            if session.submittedReview(id) {
                shown = nil
                issue = "Couldn’t confirm the result. Refresh this proposal. Do not resend."
            } else {
                shown = nil
                issue = "Couldn’t verify this version. Refresh before deciding."
            }
        }
    }
    private func open(_ file: Review.File) async {
        guard !busy, let user = actor, valid(ticket, user), let name = file.name,
              shown?.exactEmail?.envelope?.attachments.contains(file) == true else { return }
        let t = ticket
        busy = true
        checked = false
        issue = nil
        defer { if t == ticket { busy = false } }
        do {
            let bytes = try await session.request("/api/assistant/documents/" + file.id, query: [.init(name: "download", value: "1")], binary: true)
            guard valid(t, user) else { return }
            guard bytes.count == file.bytes,
                  SHA256.hash(data: bytes).map({ String(format: "%02x", $0) }).joined() == file.hash else { throw DeskError.changed }
            let target = try AttachmentStore.destination(for: name)
            do { try bytes.write(to: target, options: [.atomic, .completeFileProtection]) }
            catch { AttachmentStore.remove(target); throw error }
            fileURL = target
            preview = target
        } catch {
            if valid(t, user) {
                shown = nil
                issue = "Couldn’t verify that attachment. Refresh the proposal."
            }
        }
    }
}
