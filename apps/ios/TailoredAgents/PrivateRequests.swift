import SwiftUI
import QuickLook

struct PrivateRequests: View {
    @EnvironmentObject private var session: NativeSession
    @State private var actor: ReviewActor?
    @State private var generation = UUID()
    @State private var foreground = false
    @State private var list: QuestionList?
    @State private var options: QuestionOptions?
    @State private var selected: PrivateQuestion?
    @State private var recipient = ""
    @State private var file = ""
    @State private var draft = ""
    @State private var search = ""
    @State private var review: PrivateSubmission?
    @State private var pending: PrivateSubmission?
    @State private var verifiedAbsent = false
    @State private var dismissPending = false
    @State private var busy = false
    @State private var note: String?
    @State private var preview: URL?
    @State private var storedFile: URL?

    private let path = "/api/assistant/deliverables"
    private var visible: Bool {
        foreground && session.tab == .vision && session.workActor?.eligible == true
    }
    private var proposed: PrivateSubmission? {
        guard let actor else { return nil }
        if let selected { return PrivateSubmission(actor: actor, text: draft, reply: selected) }
        guard let options, let member = options.members.first(where: { $0.id == recipient }) else { return nil }
        let pin = options.files.first { $0.id == file }
        guard file.isEmpty || pin != nil else { return nil }
        return PrivateSubmission(actor: actor, text: draft, member: member, file: pin)
    }
    private var enabled: Bool {
        #if DEBUG
        if session.preview { return ProcessInfo.processInfo.arguments.contains("-fictional-requests") }
        #endif
        return !session.preview
    }

    var body: some View {
        ScrollViewReader { proxy in
            DeskPage(title: "Private requests") {
                Text("Only you and one teammate. These messages stay out of team records and Vision’s chat history.")
                    .font(.subheadline).foregroundStyle(.secondary).id("top")
                if let note { Text(note).foregroundStyle(Ink.amber) }
                if busy { ProgressView() }
                if visible, let actor, actor == session.workActor {
                    if let review { confirmation(review) }
                    else if pending != nil { recovery }
                    else if let selected { conversation(selected) }
                    else if let options { compose(options) }
                    else if let list, list.enabled { inbox(list) }
                    else if list != nil { Text("Private requests are unavailable for this sign-in.") }
                    else if !busy { Button("Refresh requests") { Task { await load() } }.frame(minHeight: 44) }
                }
            }
            .disabled(busy)
            .onChange(of: selected?.id) { _, _ in proxy.scrollTo("top") }
            .onChange(of: review?.id) { _, _ in proxy.scrollTo("top") }
            .onChange(of: note) { _, _ in proxy.scrollTo("top") }
        }
        .onAppear { foreground = UIApplication.shared.applicationState == .active }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in foreground = false; reset() }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in foreground = true }
        .task(id: visible ? session.epoch : nil) {
            reset()
            guard visible else { return }
            actor = session.workActor
            await load()
            while visible && !Task.isCancelled && !session.preview {
                do { try await Task.sleep(for: .seconds(15)) } catch { return }
                await checkAudience()
            }
        }
        .onDisappear { foreground = false; reset() }
        .quickLookPreview($preview)
        .onChange(of: preview) { _, value in if value == nil { removePreview() } }
    }

    @ViewBuilder private func inbox(_ value: QuestionList) -> some View {
        Button("Ask privately", systemImage: "square.and.pencil") { Task { await load(asking: true) } }
            .buttonStyle(.borderedProminent).controlSize(.large).disabled(!enabled)
        TextField("Search private messages", text: $search).textFieldStyle(.roundedBorder)
            .submitLabel(.search).onSubmit { Task { await load() } }
        Button(search.isEmpty ? "Refresh requests" : "Search") { Task { await load() } }
            .frame(minHeight: 44).disabled(search.utf16.count > 160)
        if value.items.isEmpty { Text(search.isEmpty ? "No private requests yet." : "No matching requests.") }
        ForEach(value.items) { row in
            Button { Task { await load(thread: row.id) } } label: {
                VStack(alignment: .leading, spacing: 8) {
                    Text(verbatim: row.person).font(.headline)
                    Text(verbatim: row.question).lineLimit(3)
                    Text(row.incoming ? "Your turn" : "Waiting for a reply").font(.caption.bold())
                        .foregroundStyle(row.incoming ? Ink.amber : Ink.blue)
                }.panel()
            }.buttonStyle(.plain).accessibilityIdentifier("private-" + row.id)
        }
    }
    @ViewBuilder private func compose(_ value: QuestionOptions) -> some View {
        if value.members.isEmpty { Text("No available teammates.") }
        else {
            Picker("To", selection: $recipient) {
                Text("Choose a teammate").tag("")
                ForEach(value.members) { member in Text(member.name + " · " + member.email).tag(member.id) }
            }.frame(minHeight: 44)
            if !value.files.isEmpty {
                Picker("Private file", selection: $file) {
                    Text("None").tag("")
                    ForEach(value.files) { f in Text("\(f.name) · v\(f.revision)").tag(f.id) }
                }.frame(minHeight: 44)
            }
            editor
        }
        back
    }
    @ViewBuilder private func conversation(_ row: PrivateQuestion) -> some View {
        Text(verbatim: row.person).font(.title2.bold())
        bubble(row.question, mine: row.author, peer: row.person)
        if let pin = row.file {
            Text("\(pin.name) · Version \(pin.revision)").font(.subheadline)
            if pin.preview {
                Button("Preview shared file", systemImage: "doc") { Task { await open(row, pin) } }.frame(minHeight: 44)
            } else { Jump(title: "Open file in My Work", path: "/dashboard/assistant?view=work") }
        }
        ForEach(row.answers) { answer in bubble(answer.text, mine: answer.mine, peer: row.person) }
        if enabled { editor }
        Button("Refresh thread") { Task { await load(thread: row.id) } }.frame(minHeight: 44)
        back
    }
    private func bubble(_ text: String, mine: Bool, peer: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: mine ? "You" : peer).font(.caption.bold()).foregroundStyle(mine ? Ink.blue : Ink.teal)
            Text(verbatim: text).textSelection(.enabled)
        }.panel()
    }
    @ViewBuilder private var editor: some View {
        TextField(selected == nil ? "Your question" : "Your reply", text: $draft, axis: .vertical)
            .lineLimit(2...10).textFieldStyle(.roundedBorder).accessibilityIdentifier("private-editor")
        if draft.utf16.count > 2000 { Text("Use 2,000 characters or fewer.").foregroundStyle(Ink.amber) }
        Button("Review private message") { note = nil; review = proposed }
            .buttonStyle(.borderedProminent).controlSize(.large).disabled(proposed == nil)
    }
    private var back: some View {
        Button("Back to requests") { finish(); Task { await load() } }.frame(minHeight: 44)
    }
    @ViewBuilder private func confirmation(_ item: PrivateSubmission) -> some View {
        Text("Only to \(item.person)").font(.headline)
        if let member = item.member { Text(verbatim: member.email) }
        if let file = item.file {
            Text("Shares \(file.name) · Version \(file.revision)").foregroundStyle(Ink.amber)
            Text(verbatim: file.hash).font(.caption.monospaced())
        }
        if let selected { Text(verbatim: selected.question).foregroundStyle(.secondary) }
        Text(verbatim: item.text).panel()
        Button(pending == nil ? "Send privately" : "Retry same message") { Task { await send(item) } }
            .buttonStyle(.borderedProminent).controlSize(.large)
        Button("Go back") { review = nil }.frame(minHeight: 44)
    }
    @ViewBuilder private var recovery: some View {
        Text("Check whether the message was saved before trying again.").font(.headline)
        Button("Check message status") { Task { await load() } }.frame(minHeight: 44)
        if verifiedAbsent { Button("Review original message") { review = pending }.frame(minHeight: 44) }
        Jump(title: "Check My Work on the web", path: "/dashboard/assistant?view=work")
        Button("Dismiss local recovery", role: .destructive) { dismissPending = true }
            .frame(minHeight: 44)
            .confirmationDialog("Stop tracking this message on this iPhone?", isPresented: $dismissPending, titleVisibility: .visible) {
                Button("Dismiss recovery", role: .destructive) {
                    do {
                        try save(nil)
                        finish()
                        Task { await load() }
                    } catch { note = "Couldn’t clear local recovery." }
                }
            } message: {
                Text("This clears only the local retry record. The message may already be saved. Check My Work before composing it again.")
            }
    }

    private func removePreview() {
        if let storedFile { AttachmentStore.remove(storedFile) }
        storedFile = nil
    }
    private func finish() {
        options = nil; selected = nil; recipient = ""; file = ""; draft = ""; review = nil
        preview = nil; removePreview()
    }
    private func reset() {
        generation = UUID()
        actor = nil; busy = false; note = nil; pending = nil; list = nil
        search = ""; verifiedAbsent = false; dismissPending = false
        finish()
    }
    private func valid(_ token: UUID) -> Bool {
        actor != nil && actor == session.workActor && visible && token == generation &&
        !Task.isCancelled && UIApplication.shared.applicationState == .active
    }
    private var key: String { session.draftKey + "private-message" }
    private func save(_ item: PrivateSubmission?) throws {
        if !session.preview { try Vault.save(key, try item.map { try JSONEncoder().encode($0) }) }
        pending = item
        verifiedAbsent = false
    }
    private func thread(_ id: String) async throws -> QuestionList {
        try await session.get(path, query: [.init(name: "questions", value: "1"), .init(name: "id", value: id)])
    }
    private func choices() async throws -> QuestionOptions {
        try await session.get(path, query: [.init(name: "options", value: "1")])
    }

    // Match the dashboard's read-only refresh while visible. A disappearing
    // audience clears the thread, preview and confirmation, even mid-composition.
    private func checkAudience() async {
        let token = generation
        guard valid(token), !busy, options == nil, pending == nil else { return }
        let before = selected
        let query = search
        do {
            if let before {
                let current = try await thread(before.id)
                guard valid(token), !busy, selected == before, pending == nil else { return }
                guard let row = current.item(before.id) else { throw DeskError.denied }
                if row != before {
                    review = nil
                    selected = row
                    note = "New activity. Check the updated thread."
                }
            } else if list != nil, query.utf16.count <= 160 {
                let fresh = try await questions(query)
                guard valid(token), !busy, selected == nil, options == nil, search == query else { return }
                list = fresh
            }
        } catch {
            if valid(token), !busy, selected == before, pending == nil, options == nil {
                finish(); list = nil; note = "Couldn’t verify access. Refresh private requests."
            }
        }
    }

    private func questions(_ query: String) async throws -> QuestionList {
        if query.isEmpty { return try await session.get(path, query: [.init(name: "questions", value: "1")]) }
        let data = try await session.request(path, body: JSONEncoder().encode(["operation":"searchQuestions", "search":query]))
        return try JSONDecoder().decode(QuestionList.self, from: data)
    }

    private func load(thread id: String? = nil, asking: Bool = false) async {
        let token = generation
        guard valid(token), !busy, search.utf16.count <= 160 else { return }
        busy = true; note = nil; verifiedAbsent = false
        defer { if token == generation { busy = false } }
        do {
            if !session.preview, let data = try Vault.read(key) { pending = try JSONDecoder().decode(PrivateSubmission.self, from: data) }
            if let item = pending {
                try await check(item, token)
            } else if asking {
                let result = try await choices()
                guard valid(token) else { return }
                options = result
            } else if let id {
                let result = try await thread(id)
                guard valid(token) else { return }
                guard let row = result.item(id) else { throw DeskError.denied }
                selected = row
            } else {
                let result = try await questions(search)
                guard valid(token) else { return }
                list = result
            }
        } catch {
            guard valid(token) else { return }
            finish(); list = nil
            note = "Couldn’t verify access. Refresh private requests."
        }
    }

    private func check(_ item: PrivateSubmission, _ token: UUID) async throws {
        let result = try await thread(item.thread)
        guard valid(token), let actor, item.author == actor.user, item.workspace == actor.workspace, item.role == actor.role,
              result.enabled else { throw DeskError.denied }
        let current = result.item(item.thread)
        if item.confirmed(in: result) {
            try save(nil)
            finish(); selected = current; note = "Private message saved."
        } else {
            let latest = item.member != nil ? try await choices() : nil
            guard valid(token) else { return }
            verifiedAbsent = (item.replyTo != nil || current == nil) &&
                item.payload(actor: actor, confirmed: true, options: latest, current: current) != nil
            selected = current
            note = verifiedAbsent ? "Message not found. Nothing was resent." : "Access or the thread changed. Do not repeat this message."
        }
    }

    private func send(_ item: PrivateSubmission) async {
        let token = generation
        guard let actor, valid(token), review == item, enabled, !busy,
              pending == nil || (pending == item && verifiedAbsent) else { return }
        busy = true; note = nil
        defer { if token == generation { busy = false } }
        do {
            let latest = item.member != nil ? try await choices() : nil
            let current = item.replyTo == nil ? nil : try await thread(item.thread).item(item.thread)
            guard valid(token) else { return }
            try await session.verifyWorkActor(actor)
            guard valid(token) else { return }
            guard current == selected, let body = item.payload(actor: actor, confirmed: true, options: latest, current: current) else {
                review = nil; options = latest; selected = current; recipient = ""; file = ""
                if current == nil && latest == nil { finish(); list = nil }
                note = "The recipient, thread or file changed. Review again."
                return
            }
            let data = try JSONEncoder().encode(body)
            try save(item)
            review = nil
            _ = try await session.request(path, body: data)
            guard valid(token) else { return }
            try await check(item, token)
        } catch {
            guard valid(token) else { return }
            finish(); list = nil
            note = pending == nil ? "Couldn’t verify this message. Nothing sent." : "Result unconfirmed. Check the saved message."
        }
    }

    private func open(_ row: PrivateQuestion, _ pin: PrivateQuestion.File) async {
        let token = generation
        guard valid(token), !busy else { return }
        busy = true
        defer { if token == generation { busy = false } }
        do {
            // This endpoint uses the question ID. The recipient gets no library permission.
            let bytes = try await session.request(path, query: [.init(name: "file", value: row.id)], binary: true)
            let current = try await thread(row.id)
            guard valid(token), current.item(row.id)?.file == pin else { throw DeskError.denied }
            let url = try AttachmentStore.destination(for: pin.name)
            do { try bytes.write(to: url, options: [.atomic,.completeFileProtection]) }
            catch { AttachmentStore.remove(url); throw error }
            storedFile = url; preview = url
        } catch {
            if valid(token) { finish(); list = nil; note = "This shared file is no longer available." }
        }
    }
}
