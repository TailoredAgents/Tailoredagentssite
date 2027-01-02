import SwiftUI
import AVFAudio

struct VisionPage: View {
    @EnvironmentObject var session: NativeSession
    @State private var refresh = UUID()
    @State private var section = "Chats"
    var body: some View {
        DeskPage(title: "Vision") {
            VStack(spacing: 8) {
                NavigationLink { NewConversation(voiceMode: true) } label: {
                    VisionHalo().frame(width: 148, height: 148)
                }.buttonStyle(.plain).accessibilityLabel("Talk to Vision")
                Text("How can I help?").font(.title2.bold())
            }.frame(maxWidth: .infinity)
            Picker("Workspace", selection: $section) {
                ForEach(["Chats","My Work","Files","Activity"], id: \.self) { Text($0) }
            }.pickerStyle(.segmented).frame(minHeight: 44)
            VStack(alignment: .leading, spacing: 12) {
                switch section {
                case "My Work": WorkSection()
                case "Activity":
                    Resource(path: "/api/assistant/work", fallback: "/vision") { (feed: WorkFeed) in
                        if feed.notifications.isEmpty { Text("No recent activity") }
                        ForEach(feed.notifications) { notice in
                            VStack(alignment: .leading) {
                                Text(notice.createdAt.when).font(.caption)
                                Text(notice.title).font(.headline)
                                if let url = PushPolicy.destination(notice.url) {
                                    Button("Open in Vision") { session.close(url) }.frame(minHeight: 44)
                                }
                            }.panel()
                        }
                    }
                case "Files": FileShelf()
                default:
                    NavigationLink { NewConversation() } label: {
                        Label("New conversation", systemImage: "square.and.pencil").frame(minHeight: 44)
                    }
                    Resource(path: "/api/assistant/chat", fallback: "/vision") { (chat: Chat) in
                        if chat.connection == nil { Jump(title: "Check Vision connection", path: "/vision") }
                        if chat.threads.isEmpty { Text("No conversations yet") }
                        ForEach(chat.threads) { thread in
                            NavigationLink { Conversation(id: thread.id, title: thread.title) } label: {
                                Label(thread.title, systemImage: "bubble.left").panel()
                            }.accessibilityIdentifier("thread-" + thread.id)
                        }
                        if chat.hasMore { Jump(title: "More conversations", path: "/vision") }
                    }
                }
            }.id(refresh)
            Jump(title: "Full Vision workspace", path: "/vision")
        }.tint(Ink.teal).toolbar {
            Button("Refresh", systemImage: "arrow.clockwise") { refresh = UUID() }
        }
    }
}

struct WorkSection: View {
    var reviewsOnly = false
    @State private var version = UUID()
    var body: some View {
        Resource(path: "/api/assistant/work", fallback: "/vision") { (feed: WorkFeed) in
            let jobs = feed.work.filter { !reviewsOnly || $0.reviewID != nil }
            Text(reviewsOnly ? "Reviews" : "Assignments").font(.headline)
            if jobs.isEmpty { Text(reviewsOnly ? "No reviews in your work queue." : "No recent assignments.").foregroundStyle(.secondary) }
            ForEach(jobs) { job in
                VStack(alignment: .leading, spacing: 6) {
                    NavigationLink(job.title) { Conversation(id: job.threadId, title: job.title) }.frame(minHeight: 44)
                    Text(job.status.readable).foregroundStyle(job.status == "completed" ? Ink.green : Ink.amber)
                    if let reason = job.reason { Text(reason) }
                    if let id = job.reviewID { ReviewLink(id: id) }
                    if !reviewsOnly {
                        ForEach(job.plan ?? []) { step in
                            Text(step.label + " · " + step.status.readable).font(.subheadline)
                        }
                        AssignmentActions(job: job) { version = UUID() }
                    }
                }.panel()
            }
        }.id(version)
    }
}

struct AssignmentActions: View {
    let job: WorkFeed.Job
    let refresh: () -> Void
    @EnvironmentObject var session: NativeSession
    @State private var pending = false
    @State private var uncertain = false
    @State private var stop = false
    var body: some View {
        if !session.preview && session.person?.viewer == false {
            if uncertain {
                Text("Status unknown. Refresh My Work before continuing.").foregroundStyle(Ink.amber)
                Button("Refresh My Work", action: refresh).frame(minHeight: 44)
            } else if ["queued","running","waiting","waiting_input","paused","blocked","outcome_unknown"].contains(job.status) {
                HStack {
                    if job.managed != true && ["queued","running","waiting"].contains(job.status) {
                        Button("Pause work") { Task { await change(false) } }.frame(minHeight: 44)
                    }
                    Button("Stop work", role: .destructive) { stop = true }.frame(minHeight: 44)
                }.disabled(pending).confirmationDialog("Stop " + job.title + "?", isPresented: $stop, titleVisibility: .visible) {
                    Button("Stop work", role: .destructive) { Task { await change(true) } }
                } message: { Text("Actions already in progress may still finish.") }
            }
        }
    }
    private func change(_ stopping: Bool) async {
        guard !pending, !uncertain else { return }
        pending = true
        var fields = ["id": job.id, "threadId": job.threadId, "operation": stopping ? "stop" : "assignment"]
        if !stopping { fields["action"] = "pause" }
        do {
            _ = try await session.request("/api/assistant/work", body: JSONEncoder().encode(fields))
            refresh()
        } catch { uncertain = true }
    }
}

struct ReviewLink: View {
    let id: String
    var body: some View {
        NavigationLink {
            DeskPage(title: "Review") {
                Resource(path: "/api/assistant/reviews", query: [.init(name: "id", value: id)], fallback: "/vision") { (review: Review) in
                    Text(review.tool.readable).font(.headline)
                    Text(review.stale ? "Out of date" : review.status.readable).foregroundStyle(Ink.amber)
                    if let input = review.input, let to = input.to, let subject = input.subject, let body = input.text {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Mailbox · " + (input.mailboxId ?? "Check sender in Vision"))
                            Text("To · " + to)
                            Text("Cc · " + (input.cc ?? []).joined(separator: ", "))
                            Text("Bcc · " + (input.bcc ?? []).joined(separator: ", "))
                            Text(subject).font(.headline)
                            Text(verbatim: body)
                            ForEach(input.attachments ?? [], id: \.id) { file in
                                Text("Attachment · \(file.id)\n\(file.hash)").font(.caption.monospaced())
                            }
                            Text("Version · " + review.inputHash).font(.caption.monospaced())
                        }.panel().textSelection(.enabled)
                    }
                    Text("Confirm the current version, recipients and attachments in Vision before approving.")
                    Jump(title: "Check current review", path: "/vision?action=" + id)
                }
            }
        } label: { Label("Review draft", systemImage: "doc.text").frame(minHeight: 44) }.tint(Ink.amber)
    }
}

struct NewConversation: View {
    var context: Agenda.Entry?
    @EnvironmentObject var session: NativeSession
    var voiceMode = false
    @State private var id: String?
    var body: some View {
        Group {
            if let id { Conversation(id: id, title: "New conversation", fresh: true, context: context, voiceMode: voiceMode) }
            else { ProgressView() }
        }.task {
            let key = session.draftKey + "new"
            if !session.preview, let data = try? Vault.read(key), let saved = String(data: data, encoding: .utf8),
               UUID(uuidString: saved) != nil { id = saved }
            else { id = UUID().uuidString.lowercased() }
        }
    }
}

struct Conversation: View {
    let id: String
    let title: String
    var fresh = false
    var context: Agenda.Entry?
    @EnvironmentObject var session: NativeSession
    var voiceMode = false
    @State private var voiceOpen = false
    @State private var spoken: SpokenTurn?
    @State private var readNew = false
    @State private var stopping = false
    @State private var active = false
    @StateObject private var speech = VisionPlayback()
    @State private var chat: Chat?
    @State private var draft = VisionDraft(threadId: "")
    @State private var issue: String?
    @State private var loading = false
    @State private var confirm = false
    @State private var existing = false
    @State private var checkedPending = false
    @State private var files = false
    @StateObject private var voice = NativeDictation()
    @FocusState private var typing: Bool
    private var key: String { session.draftKey + id }
    var body: some View {
        DeskPage(title: title) {
            if loading { ProgressView("Checking conversation") }
            if let issue { Text(issue).foregroundStyle(Ink.amber) }
            if draft.requestId != nil {
                Text("Submission unconfirmed. Refresh this conversation before trying again.").foregroundStyle(Ink.amber)
                Text(verbatim: draft.message).textSelection(.enabled).panel()
                Button("Check submission") { Task { await refresh() } }.frame(minHeight: 44).disabled(loading)
                if checkedPending && chat?.canSend == true {
                    Button("Retry original request") { confirm = true }.frame(minHeight: 44).disabled(loading)
                }
            }
            if let chat {
                if chat.historyLimited { Text("Most recent 100 turns") }
                ForEach(chat.turns) { turn in TurnCard(turn: turn) }
                ForEach(chat.briefs ?? []) { brief in
                    Text(brief.label).font(.headline)
                    Text(brief.answer ?? brief.status.readable)
                    ForEach(brief.citations.indices, id: \.self) { i in
                        let citation = brief.citations[i]
                        Text(verbatim: citation.quote)
                        if let path = citation.url, NativePolicy.destination(path) != nil { Jump(title: "View source", path: path) }
                    }
                }
                if draft.requestId == nil && chat.canSend && draft.threadId == id {
                    if let context {
                        Button("Include \(context.title)") {
                            draft.message += "\n\(context.title) · \(context.detail) \(context.due ?? "")\n\(context.path)"
                        }.frame(minHeight: 44)
                    }
                    Text("Vision · \(chat.connection?.mode.readable ?? "") mode").font(.caption)
                    TextField("Message Vision", text: $draft.message, axis: .vertical)
                        .lineLimit(2...10).focused($typing).panel().accessibilityIdentifier("vision-message")
                    if !session.preview {
                        Button {
                            voiceOpen = true
                            dictate()
                        } label: {
                            Label(voice.recording ? "Stop dictation" : "Dictate on this iPhone",
                                  systemImage: voice.recording ? "stop.circle" : "mic")
                                .frame(minHeight: 44)
                        }.disabled(voice.requesting || (!voice.recording && !voice.transcript.isEmpty))
                        if let notice = voice.notice { Text(notice).font(.footnote) }
                        if !voice.transcript.isEmpty {
                            Text(verbatim: voice.transcript).panel()
                            if !voice.recording {
                                HStack {
                                    Button("Add to draft") {
                                        draft.message += (draft.message.isEmpty ? "" : " ") + voice.transcript
                                        voice.transcript = ""
                                    }
                                    Spacer()
                                    Button("Discard dictation") { voice.transcript = "" }
                                }.frame(minHeight: 44)
                            }
                        }
                    }
                    HStack {
                        Button("Files (\(draft.fileIds.count))", systemImage: "paperclip") { files = true }.disabled(voice.recording)
                        Spacer()
                        Button("Send", systemImage: "arrow.up.circle.fill") { typing = false; confirm = true }
                            .disabled(session.preview || loading || voice.recording || !voice.transcript.isEmpty || draft.message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || draft.message.utf16.count > 8000)
                    }.frame(minHeight: 44)
                    Text("Use the keyboard microphone to dictate. Review your words before sending.").font(.footnote).foregroundStyle(.secondary)
                }
            }
            Jump(title: "Continue in full Vision", path: fresh && !existing ? "/vision" : "/vision?thread=" + id)
        }
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .top, spacing: 0) {
            if voiceOpen && !typing {
                VoicePanel(voice: voice, speech: speech, readNew: $readNew, chat: chat,
                           canDictate: canDictate, dictate: dictate, stop: { stopping = true })
            }
        }
        .toolbar {
            Button(voiceOpen ? "Close voice" : "Voice", systemImage: voiceOpen ? "xmark" : "waveform") {
                typing = false
                if voiceOpen { silence() }
                voiceOpen.toggle()
            }
            if typing { Button("Done") { typing = false } }
            Button("Refresh", systemImage: "arrow.clockwise") { Task { await refresh() } }.disabled(loading)
        }
        .confirmationDialog("Stop this response? Work already in progress might still finish.", isPresented: $stopping) {
            Button("Stop request", role: .destructive) { Task { await cancelTurn() } }
        }
        .sheet(isPresented: $files) {
            NavigationStack {
                DeskPage(title: "Select files") {
                    Resource(path: "/api/assistant/documents", fallback: "/vision") { (list: Documents) in
                        ForEach(list.items) { file in
                            let chosen = draft.fileIds.contains(file.id)
                            Button {
                                if chosen { draft.fileIds.removeAll { $0 == file.id } }
                                else { draft.fileIds.append(file.id) }
                            } label: {
                                Label(file.name + " · " + file.status.readable, systemImage: chosen ? "checkmark.circle.fill" : "circle").frame(minHeight: 44)
                            }.disabled(!chosen && (file.status != "ready" || draft.fileIds.count >= 5))
                        }
                    }
                    Button("Clear selection") { draft.fileIds = [] }.frame(minHeight: 44)
                }.toolbar { Button("Done") { files = false } }
            }
        }
        .confirmationDialog("Submit to Vision using your current permissions and budget?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Send to Vision") { Task { await submit() } }
        } message: { Text("Mode · \(chat?.connection?.mode.readable ?? ""). Direct mode can take actions. \(draft.fileIds.count) selected files.") }
        .task {
            active = true
            if voiceMode { voiceOpen = true }
            do {
                if !session.preview, let data = try Vault.read(key) {
                    draft = try JSONDecoder().decode(VisionDraft.self, from: data)
                } else { draft = VisionDraft(threadId: id) }
                await refresh()
            } catch { issue = "Couldn’t open your protected draft." }
        }
        .task(id: chat?.busy) {
            while chat?.busy == true && !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(voiceOpen && spoken != nil ? 2 : 5)) } catch { return }
                await refresh()
                if issue != nil { break }
            }
        }
        .onChange(of: typing) { _, value in if value { speech.stop() } }
        .onChange(of: session.tab) { _, _ in silence() }
        .onChange(of: session.inFullView) { _, opened in if opened { silence() } }
        .onChange(of: readNew) { _, value in if !value { spoken = nil } }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in silence() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)) { _ in silence() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)) { note in
            if let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
               reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { silence() }
        }
        .onDisappear { active = false; silence() }
        .onChange(of: draft.message) { _, _ in saveChanges() }
        .onChange(of: draft.fileIds) { _, _ in saveChanges() }
    }
    private var canDictate: Bool {
        !session.preview && draft.requestId == nil && draft.threadId == id && chat?.canSend == true &&
            !voice.requesting && voice.transcript.isEmpty && !loading
    }
    private func dictate() {
        if voice.recording { voice.stop(); return }
        guard canDictate else { return }
        speech.stop()
        typing = false
        Task { await voice.start() }
    }
    private func silence() {
        spoken = nil
        readNew = false
        speech.stop()
        voice.stop()
    }
    private func cancelTurn() async {
        guard !session.preview, !loading, let chat, chat.busy, !chat.viewer,
              let last = chat.turns.last, last.managed != true, chat.analysisContext == nil else { return }
        silence()
        loading = true
        defer { loading = false }
        do {
            let body = ["operation":"stop", "threadId":id, "requestId":last.id]
            let data = try await session.request("/api/assistant/chat", body: JSONEncoder().encode(body))
            apply(try JSONDecoder().decode(Chat.self, from: data))
        } catch {
            self.chat = nil
            issue = "Stop unconfirmed. Refresh the conversation to check its status."
        }
    }
    private func persist() throws {
        guard !session.preview, session.person != nil, draft.threadId == id else { return }
        let empty = draft.requestId == nil && draft.message.isEmpty && draft.fileIds.isEmpty
        try Vault.save(key, empty ? nil : JSONEncoder().encode(draft))
        if fresh {
            let pointer = session.draftKey + "new"
            if !empty && !existing { try Vault.save(pointer, Data(id.utf8)) }
            else if try Vault.read(pointer) == Data(id.utf8) { try Vault.save(pointer, nil) }
        }
    }
    private func saveChanges() {
        do { try persist() } catch { issue = "Your changes could not be saved to this iPhone." }
    }
    private func apply(_ value: Chat) {
        chat = value
        if value.threads.contains(where: { $0.id == id }) || !value.turns.isEmpty { existing = true }
        if let pending = spoken, !value.busy {
            spoken = nil
            if active, voiceOpen, readNew, !session.locked, !session.inFullView,
               UIApplication.shared.applicationState == .active,
               let answer = pending.response(in: value, threadID: id) {
                speech.read(answer)
            }
        }
        draft.reconcile(value)
        saveChanges()
    }
    private func refresh() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let query = fresh && !existing && draft.requestId == nil ? [] : [URLQueryItem(name: "thread", value: id)]
            let value: Chat
            do {
                value = try await session.get("/api/assistant/chat", query: query)
            } catch DeskError.incompatible where fresh && draft.requestId != nil {
                // A lost first POST may never have created the thread. Read the server list
                // and permit only replay of the original immutable request identifier.
                let latest: Chat = try await session.get("/api/assistant/chat")
                guard !latest.threads.contains(where: { $0.id == id }) else { throw DeskError.uncertain }
                value = latest
            }
            issue = nil
            apply(value)
            checkedPending = draft.requestId != nil
        } catch { silence(); issue = error.localizedDescription; chat = nil }
    }
    private func submit() async {
        guard !loading, !session.preview, chat?.canSend == true else { return }
        let replay = draft.pending
        guard replay == nil || checkedPending, let payload = replay ?? draft.prepare() else { return }
        checkedPending = false
        loading = true
        defer { loading = false }
        do { try persist() } catch {
            if replay == nil { draft.requestId = nil }
            issue = "Unable to protect this draft. No request sent."
            return
        }
        do {
            speech.stop()
            if voiceOpen && readNew && replay == nil {
                spoken = SpokenTurn(thread: id, request: payload.requestId)
            }
            let data = try await session.request("/api/assistant/chat", body: JSONEncoder().encode(payload))
            issue = nil
            apply(try JSONDecoder().decode(Chat.self, from: data))
        } catch { spoken = nil; issue = DeskError.uncertain.localizedDescription }
    }
}

struct TurnCard: View {
    let turn: Chat.Turn
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: turn.user_message).panel(Ink.blue.opacity(0.12))
            Label("Vision · " + turn.status.readable, systemImage: "diamond.circle").foregroundStyle(Ink.teal)
            if let response = turn.assistant_message { Text(verbatim: response).textSelection(.enabled) }
            if let reason = turn.blocked_reason { Text(reason).foregroundStyle(Ink.amber) }
            if let review = turn.waiting_action_id { ReviewLink(id: review) }
            if let activity = turn.activity, !activity.isEmpty {
                DisclosureGroup("Activity") {
                    ForEach(activity.indices, id: \.self) { index in
                        Text(activity[index].label + " · " + activity[index].status.readable)
                    }
                }.frame(minHeight: 44)
            }
            if let sources = turn.citations {
                ForEach(sources.indices, id: \.self) { index in Text(verbatim: sources[index].quote).font(.footnote) }
            }
        }
    }
}
