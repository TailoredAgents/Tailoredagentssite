import SwiftUI
import AVFAudio

private extension Ink {
    static let chatAccent = Color(red: 0.19, green: 0.36, blue: 0.83)
    static let chatSurface = Ink.pair(0x1c1c1e, 0xf2f2f7)
}

struct VisionMark: View {
    let size: CGFloat
    // Raw shared web asset, outside Assets.xcassets.
    private static let mark = Bundle.main.path(forResource: "vision", ofType: "png").flatMap { UIImage(contentsOfFile: $0) }
    var body: some View {
        Group {
            if let mark = Self.mark {
                Image(uiImage: mark).renderingMode(.original).resizable()
            } else {
                Image(systemName: "text.bubble").resizable().scaledToFit().foregroundStyle(Ink.teal)
            }
        }.frame(width: size, height: size).clipShape(RoundedRectangle(cornerRadius: size * 0.26))
            .accessibilityHidden(true)
    }
}

private extension View {
    @ViewBuilder func visionAnchor() -> some View {
        if #available(iOS 18, *) {
            defaultScrollAnchor(.bottom, for: .initialOffset).defaultScrollAnchor(.bottom, for: .alignment)
        } else { defaultScrollAnchor(.bottom) }
    }
}

struct NewConversation: View {
    var root = false
    var context: Agenda.Entry?
    @EnvironmentObject var session: NativeSession
    @State private var id: String?
    var body: some View {
        Group {
            if let id { Conversation(id: id, title: "New conversation", fresh: true, context: context, root: root) }
            else { ProgressView() }
        }.task {
            guard id == nil else { return }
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
    var root = false
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var session: NativeSession
    @State private var voiceOpen = false
    @State private var liveSelected = false
    @State private var voiceIntent = UUID()
    @State private var setup: VisionSetup?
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
    @State private var following = true
    @State private var uncertainVoice = false
    @State private var checkingAccess = false
    // A standard compact toolbar on iOS 26 reports a 36-point control.
    // Reserve a full 44-point hit area independent of the symbol size.
    private var header: some View {
        HStack(spacing: 2) {
            if root {
                NavigationLink { VisionLibrary() } label: {
                    Image(systemName: "sidebar.left").frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("History, work and files").accessibilityIdentifier("vision-library")
            } else {
                Button { dismiss() } label: {
                    Image(systemName: "chevron.backward").font(.headline)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }.accessibilityLabel("Back")
            }
            Text(verbatim: fresh ? "Vision" : title)
                .font(.headline).lineLimit(1).accessibilityAddTraits(.isHeader)
                .frame(maxWidth: .infinity, alignment: .leading)
            Menu {
                Button { readNew.toggle(); if !readNew { speech.stop() } } label: {
                    Label(readNew ? "Mute spoken replies" : "Speak new replies",
                          systemImage: readNew ? "speaker.wave.2.fill" : "speaker.slash")
                }
                NavigationLink("New conversation") { NewConversation() }
                NavigationLink("History, work and files") { VisionLibrary() }
                Button("Refresh", systemImage: "arrow.clockwise") { Task { await refresh() } }.disabled(loading)
                Button("Access and allowance", systemImage: "lock.shield") {
                    session.open("/dashboard/assistant?view=settings")
                }
                if chat?.analysisContext != nil || chat?.turns.last?.managed == true || issue != nil {
                    Jump(title: "Workflow details on the web", path: fresh && !existing ? "/vision" : "/vision?thread=" + id)
                }
            } label: {
                Image(systemName: "person.crop.circle").font(.system(size: 21))
                    .frame(width: 44, height: 44).contentShape(Rectangle())
            }.accessibilityLabel("Conversation options")
            if let chat, chat.canTalk || (chat.canConnect && !chat.budgetBlocked && session.person?.viewer == false) {
                Button {
                    if chat.canTalk { openVoice() }
                    else { setup = .voice }
                } label: {
                    Image(systemName: "phone.fill")
                        .font(.system(size: 18)).foregroundStyle(Ink.teal)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("Talk to Vision")
                .accessibilityHint(session.offersLiveAudio(chat, thread: id)
                    ? "Choose live audio or local speech before listening starts."
                    : "Starts listening. A pause sends text to this chat using your Vision allowance.")
                .disabled(voice.recording || voice.requesting || loading || checkingAccess || !voice.transcript.isEmpty ||
                          chat.busy || uncertainVoice || draft.requestId != nil || draft.threadId != id)
            }
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 12).padding(.vertical, 4)
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            transcript
            composer
        }
        .background(Color(uiColor: .systemBackground))
        .toolbar(.hidden, for: .navigationBar)
        .alert("Use Vision on this iPhone?", isPresented: Binding(
            get: { setup != nil }, set: { if !$0 { setup = nil } }
        ), presenting: setup) { choice in
            Button(choice == .voice ? "Allow and talk" : "Allow chat") {
                Task { await connect(choice == .voice) }
            }
            Button("Cancel", role: .cancel) {}
        } message: { choice in Text(choice.disclosure) }
        .fullScreenCover(isPresented: $voiceOpen, onDismiss: {
            if uncertainVoice || chat?.busy == true { Task { await refresh() } }
        }) {
            if liveSelected {
                LiveRoom(thread: id, chat: chat, uncertain: $uncertainVoice) { liveSelected = false }
            } else {
                VoiceRoom(thread: id, chat: $chat, uncertain: $uncertainVoice, update: apply)
            }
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
        } message: { Text("Mode · \(chat?.connection?.mode.readable ?? ""). \(chat?.connection?.mode == "direct" ? "Direct mode can take actions. " : "")\(draft.fileIds.count) selected files.") }
        .task {
            active = true
            if draft.threadId == id {
                if !voiceOpen && chat?.canSend != true { await refresh() }
                return
            }
            do {
                if !session.preview, let data = try Vault.read(key) {
                    draft = try JSONDecoder().decode(VisionDraft.self, from: data)
                } else { draft = VisionDraft(threadId: id) }
                await refresh()
            } catch { issue = "Couldn’t open your protected draft." }
        }
        .task(id: chat?.busy == true && !voiceOpen) {
            while chat?.busy == true && !voiceOpen && !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(spoken != nil ? 2 : 5)) } catch { return }
                await refresh()
                if issue != nil { break }
            }
        }
        .onChange(of: typing) { _, value in if value { speech.stop() } }
        .onChange(of: session.locked) { _, locked in if locked { silence() } }
        .onChange(of: session.tab) { _, _ in silence() }
        .onChange(of: session.inFullView) { _, opened in
            if opened { silence() }
            else if active && session.tab == .vision { Task { await refresh() } }
        }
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
    private var transcript: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    if let issue { Text(issue).foregroundStyle(Ink.amber) }
                    if uncertainVoice {
                        Text("Voice request unconfirmed. Check the conversation before continuing.").foregroundStyle(Ink.amber)
                        Button("Check conversation") { Task { await refresh() } }.frame(minHeight: 44)
                    }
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
                        if chat.turns.isEmpty && chat.canSend && draft.requestId == nil && !uncertainVoice {
                            starters
                        }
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
                        if chat.busy && !chat.viewer && chat.turns.last?.managed != true && chat.analysisContext == nil {
                            Button("Stop request", systemImage: "stop.fill") { stopping = true }.frame(minHeight: 44)
                        } else if chat.canConnect && session.person?.viewer == false {
                            if checkingAccess {
                                Button("Check connection") { Task { await refresh() } }.frame(minHeight: 44).disabled(loading)
                            } else {
                                VisionAccess(chat: chat, setup: $setup, recheck: refresh).disabled(loading)
                            }
                        } else if let reason = chat.chatBlock {
                            Text(reason).foregroundStyle(.secondary)
                            if chat.canResume {
                                VisionTaskReply(chat: chat, thread: id, update: apply).id(chat.turns.last?.id)
                            }
                            Button("Check again") { Task { await refresh() } }.frame(minHeight: 44).disabled(loading)
                        }
                    } else if loading {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
                    } else {
                        Button("Try again") { Task { await refresh() } }.frame(minHeight: 44)
                    }
                    Color.clear.frame(height: 1).id("bottom")
                        .onGeometryChange(for: Bool.self) { marker in
                            (marker.bounds(of: .scrollView)?.maxY ?? 0) >= -16
                        } action: { following = $0 }
                }.padding(.horizontal, 18).padding(.top, 16)
            }
            .visionAnchor()
            .scrollDismissesKeyboard(.interactively)
            .refreshable { await refresh() }
            .onChange(of: chat?.turns.last?.assistant_message) { _, _ in
                if following { DispatchQueue.main.async { proxy.scrollTo("bottom", anchor: .bottom) } }
            }
            .overlay(alignment: .bottomTrailing) {
                if !following && chat?.turns.isEmpty == false {
                    Button { proxy.scrollTo("bottom", anchor: .bottom) } label: {
                        Image(systemName: "arrow.down").padding(12).background(.regularMaterial, in: Circle()).shadow(radius: 2)
                    }.accessibilityLabel("Latest reply").padding()
                }
            }
        }
    }

    private var starters: some View {
        VStack(alignment: .leading, spacing: 18) {
            VisionMark(size: 46)
            Text("What’s on your mind?").font(.title.bold())
            ForEach(["What needs my attention today?", "Prepare me for my next meeting.", "What am I waiting on?"], id: \.self) { prompt in
                Button { draft.message = prompt; typing = true } label: {
                    HStack { Text(prompt); Spacer(); Image(systemName: "arrow.up.left") }
                        .padding().background(Ink.chatSurface, in: RoundedRectangle(cornerRadius: 18))
                }.disabled(!draft.message.isEmpty || voice.recording)
            }
        }.padding(.vertical, 32)
    }

    private var composer: some View {
        VStack(spacing: 8) {
            if speech.running {
                Button("Stop speaking", systemImage: "stop.fill") { speech.stop() }.frame(minHeight: 44)
            } else if let issue = speech.issue { Text(issue).font(.footnote) }
            if chat?.canSend == true && chat?.canTalk == false {
                Text("Voice isn’t enabled for this chat. You can still dictate a draft.").font(.footnote)
                Button("Refresh voice access") { Task { await refresh() } }.frame(minHeight: 44).disabled(loading)
            }
            if chat?.canTalk != true, let last = chat?.turns.last, last.status == "completed",
               last.waiting_action_id == nil, let text = last.assistant_message, !text.isEmpty && !voice.recording && !speech.running {
                Button("Read reply", systemImage: "speaker.wave.2") { speech.read(text) }.frame(minHeight: 44)
            }
            if chat?.canSend == true && draft.requestId == nil && draft.threadId == id && !uncertainVoice {
                if let context {
                    Button("Include \(context.title)") {
                        draft.message += "\n\(context.title) · \(context.detail) \(context.due ?? "")\n\(context.path)"
                    }.frame(minHeight: 44)
                }
                if voice.recording { Label("Listening · Tap stop to edit", systemImage: "waveform").foregroundStyle(Ink.teal) }
                if let notice = voice.notice { Text(notice).font(.footnote) }
                if !voice.transcript.isEmpty {
                    ScrollView { Text(verbatim: voice.transcript) }.frame(maxHeight: 80)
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
                if draft.message.utf16.count > 8000 { Text("Shorten your message to 8,000 characters.").foregroundStyle(Ink.amber) }
                HStack(alignment: .bottom, spacing: 4) {
                    Button { files = true } label: { Image(systemName: "paperclip").frame(width: 44,height: 44) }
                        .disabled(voice.recording).accessibilityLabel("Files (\(draft.fileIds.count))")
                        .overlay(alignment: .topTrailing) { if !draft.fileIds.isEmpty { Text("\(draft.fileIds.count)").font(.caption) } }
                    TextField("Message Vision", text: $draft.message, axis: .vertical).focused($typing).lineLimit(1...6)
                        .disabled(voice.recording).padding(.vertical, 11).accessibilityIdentifier("composer")
                    Button(action: dictate) {
                        Image(systemName: voice.recording ? "stop.circle.fill" : "mic").frame(width: 44,height: 44)
                    }.disabled(!voice.recording && !canDictate).accessibilityLabel(voice.recording ? "Stop listening" : "Speak a request")
                    Button { typing = false; confirm = true } label: {
                        Image(systemName: "arrow.up.circle.fill").font(.system(size: 34)).frame(width: 44,height: 44)
                    }.disabled(session.preview || loading || voice.recording || voice.requesting || !voice.transcript.isEmpty ||
                               draft.message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || draft.message.utf16.count > 8000)
                        .accessibilityLabel("Send request")
                }.padding(.horizontal, 8).padding(.vertical, 5)
                    .background(Ink.chatSurface, in: RoundedRectangle(cornerRadius: 24))
            }
        }.padding(.horizontal, 12).padding(.vertical, 8).font(.body)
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
    private func openVoice() {
        guard active, !voiceOpen, !session.locked, !session.inFullView,
              UIApplication.shared.applicationState == .active,
              chat?.canTalk == true, !uncertainVoice, draft.requestId == nil,
              draft.threadId == id, !voice.requesting, !voice.recording, voice.transcript.isEmpty else { return }
        typing = false
        silence()
        liveSelected = session.offersLiveAudio(chat, thread: id)
        voiceOpen = true
    }
    private func silence() {
        voiceIntent = UUID()
        setup = nil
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
            if active, !voiceOpen, readNew, !session.locked, !session.inFullView,
               UIApplication.shared.applicationState == .active,
               let answer = pending.response(in: value, threadID: id) {
                speech.read(answer)
            }
        }
        draft.reconcile(value)
        saveChanges()
    }
    private func connect(_ talk: Bool) async {
        guard !loading, !checkingAccess, session.person?.viewer == false, chat?.canConnect == true,
              !session.locked, !session.inFullView, active else { return }
        let epoch = session.epoch, intent = voiceIntent
        func accept(_ state: Chat) {
            apply(state)
            if talk, intent == voiceIntent, epoch == session.epoch, !Task.isCancelled { openVoice() }
        }
        loading = true
        issue = nil
        defer { loading = false }
        do {
            // A connection may have been established since the dialog was opened.
            let query = fresh && !existing ? [] : [URLQueryItem(name: "thread", value: id)]
            let before: Chat = try await session.get("/api/assistant/chat", query: query)
            guard epoch == session.epoch, !session.locked, !session.inFullView, active, !Task.isCancelled else { return }
            guard before.canConnect else { accept(before); return }
            guard intent == voiceIntent else { return }
            checkingAccess = true
            let payload = try JSONEncoder().encode(VisionConnectionRequest())
            do {
                _ = try await session.request("/api/assistant/chat", body: payload)
            } catch DeskError.changed {
                // Another device may have connected after preflight. Read once, never replace.
            }
            guard epoch == session.epoch, !session.locked, !session.inFullView, active, !Task.isCancelled else { return }
            // Setup returns a root projection. Always reload the original conversation.
            let after: Chat = try await session.get("/api/assistant/chat", query: query)
            guard epoch == session.epoch, !session.locked else { return }
            accept(after)
            checkingAccess = after.connection == nil
            if checkingAccess { issue = "Couldn’t verify existing access. Check Access and allowance in the menu." }
        } catch {
            issue = checkingAccess ? "Connection unconfirmed. Check its status before trying again." : error.localizedDescription
        }
    }

    private func refresh() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let query = fresh && !existing && draft.requestId == nil && !uncertainVoice ? [] : [URLQueryItem(name: "thread", value: id)]
            let value: Chat
            do {
                value = try await session.get("/api/assistant/chat", query: query)
            } catch DeskError.incompatible where fresh && (draft.requestId != nil || uncertainVoice) {
                // A lost first POST may never have created the thread. Read the server list
                // and permit only replay of the original immutable request identifier.
                let latest: Chat = try await session.get("/api/assistant/chat")
                guard !latest.threads.contains(where: { $0.id == id }) else { throw DeskError.uncertain }
                value = latest
            }
            issue = nil
            apply(value)
            checkedPending = draft.requestId != nil
            uncertainVoice = false
            checkingAccess = false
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
            if readNew && replay == nil {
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
        VStack(alignment: .leading, spacing: 14) {
            Text(verbatim: turn.user_message).padding(.horizontal, 16).padding(.vertical, 12)
                .foregroundStyle(.white).background(Ink.chatAccent, in: RoundedRectangle(cornerRadius: 20))
                .frame(maxWidth: .infinity, alignment: .trailing).padding(.leading, 36)
            HStack {
                VisionMark(size: 24)
                Text("Vision").font(.subheadline.bold())
                if turn.status != "completed" { Text(turn.status.readable).font(.subheadline).foregroundStyle(.secondary) }
            }
            if let response = turn.assistant_message {
                Text((try? AttributedString(markdown: response, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(response))
                    .textSelection(.enabled)
                    .environment(\.openURL, OpenURLAction { _ in .discarded })
            }
            if let reason = turn.blocked_reason { Text(reason).foregroundStyle(Ink.amber) }
            if let review = turn.waiting_action_id {
                ReviewLink(id: review).accessibilityIdentifier("chat-review-" + review)
            }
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
