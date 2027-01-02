import SwiftUI
import AVFAudio

struct VoiceRoom: View {
    let thread: String
    @Binding var chat: Chat?
    @Binding var uncertain: Bool
    let update: (Chat) -> Void
    @EnvironmentObject private var session: NativeSession
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @StateObject private var mic = NativeDictation()
    @StateObject private var speech = VisionPlayback()
    @State private var settings = false
    @State private var entered = false
    @State private var started = false
    @State private var stage: VoicePhase = .idle
    @State private var userLine = ""
    @State private var reply = ""
    @State private var notice = ""
    @State private var loop: Task<Void, Never>?
    @State private var generation = UUID()
    @State private var pending: String?
    @State private var pendingEpoch: UUID?
    @State private var closing = false
    @State private var stopping = false
    #if DEBUG
    @State private var sample = 0
    #endif

    private var phase: VoicePhase {
        if speech.speaking { return .speaking }
        if speech.running { return .preparing }
        return stage
    }
    private var available: Bool {
        guard chat?.canTalk == true, !uncertain, !stopping else { return false }
        #if DEBUG
        if session.preview { return ProcessInfo.processInfo.arguments.contains("-fictional-dialogue") }
        #endif
        return !session.preview
    }
    private var scopeHint: String {
        chat?.voiceAgent == true
            ? "Vision can look up work you can access. Review any proposed changes on screen."
            : "Voice can discuss this chat. Use text chat to request work."
    }
    private var hint: String {
        switch phase {
        case .listening: "A pause sends text to this chat. No audio is uploaded."
        case .thinking: "Pause to interrupt"
        case .speaking: loop == nil ? "Tap the ring to stop" : "Tap the ring to interrupt"
        case .paused: available && started ? "Tap the ring to resume" : ""
        case .preparing: "Setting up audio…"
        case .idle: ""
        }
    }
    private var line: String {
        if let error = speech.issue, !speech.running && loop == nil { return error }
        if !notice.isEmpty { return notice }
        if phase == .idle || (!started && phase == .paused) {
            return available ? scopeHint :
                chat?.chatBlock ?? (session.preview ? "Tap Read reply to hear Vision." : "Voice access changed. Return to chat and refresh.")
        }
        return [userLine, reply].filter { !$0.isEmpty }.joined(separator: "\n\n")
    }
    private var lastAnswer: String? {
        guard let last = chat?.turns.last, last.status == "completed",
              last.waiting_action_id == nil, let text = last.assistant_message, !text.isEmpty else { return nil }
        return text
    }

    var body: some View {
        GeometryReader { bounds in
            let diameter = min(bounds.size.width * 0.94, bounds.size.height * (typeSize.isAccessibilitySize ? 0.32 : 0.47))
            VStack(spacing: 12) {
                HStack {
                    Button { pause(); settings = true } label: {
                        Image(systemName: "slider.horizontal.3").frame(width: 44, height: 44).background(.white.opacity(0.09), in: Circle())
                    }.accessibilityLabel("Voice settings")
                    Spacer()
                    Button { end() } label: {
                        Image(systemName: "xmark").frame(width: 44, height: 44).background(.white.opacity(0.09), in: Circle())
                    }.accessibilityLabel("End conversation")
                }.overlay {
                    Text("VISION").tracking(5).font(.system(size: 15, weight: .semibold, design: .rounded))
                }.padding(.horizontal, 22)
                Spacer(minLength: 0)
                let ring = VoiceRing(meter: stage == .listening ? mic.meter : speech.meter, phase: phase)
                    .frame(width: diameter, height: diameter).contentShape(Circle())
                if speech.running || (phase == .paused && available && started) {
                    Button { interact() } label: { ring }
                        .buttonStyle(.plain)
                        .accessibilityLabel(speech.running ? (loop == nil ? "Stop speaking" : "Interrupt") : "Resume listening")
                } else {
                    ring.accessibilityHidden(true)
                }
                Text(phase.rawValue).font(.system(.title, design: .rounded, weight: .semibold))
                ScrollViewReader { proxy in
                    ScrollView {
                        Text(verbatim: line.isEmpty ? hint : line)
                            .font(.title3).foregroundStyle(Color(white: 0.84)).lineSpacing(4)
                            .frame(maxWidth: .infinity).padding(.horizontal, 32)
                        Color.clear.frame(height: 1).id("end")
                    }.id(phase)
                    .onChange(of: line) { _, _ in proxy.scrollTo("end") }
                }.frame(maxHeight: .infinity)
                if !line.isEmpty && !hint.isEmpty {
                    Text(hint).font(.footnote).foregroundStyle(.cyan)
                }
                controls
            }.frame(width: bounds.size.width, height: bounds.size.height)
        }
        .background(LinearGradient(colors: [Color(red: 0.025, green: 0.06, blue: 0.12), .black], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
        .foregroundStyle(.white).multilineTextAlignment(.center)
        .onAppear {
            // Only a new, explicit Talk request may start capture. Settings,
            // interruptions and foreground transitions never resume it.
            guard !entered else { return }
            entered = true
            if available { start() }
        }
        .confirmationDialog("Voice settings", isPresented: $settings, titleVisibility: .visible) {
            Button("Open microphone and speech settings") {
                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            }
        } message: {
            Text(scopeHint + " Your iPhone sends text to this chat using your Vision allowance. Audio stays on the phone. Pause stops listening and playback. Tap the ring to interrupt a reply.")
        }
        .onChange(of: session.epoch) { _, _ in end() }
        .onChange(of: session.tab) { _, _ in end() }
        .onChange(of: session.locked) { _, locked in if locked { end() } }
        .onChange(of: session.inFullView) { _, full in if full { end() } }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            if !mic.requesting { pause() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification)) { _ in end() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)) { _ in pause() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)) { note in
            if let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
               reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { pause() }
        }
        .onDisappear { pause() }
    }

    @ViewBuilder private var controls: some View {
        #if DEBUG
        if session.preview && speech.measured && !speech.running && loop == nil { Text("Output measured").font(.caption) }
        #endif
        HStack {
            if loop == nil && !speech.running, let text = lastAnswer {
                Button("Read reply") { notice = ""; reply = text; userLine = ""; play(text) }
                    .frame(minHeight: 44)
            }
            if loop != nil || (started && available && !speech.running) {
                Button {
                    if loop == nil { start() } else { pause() }
                } label: {
                    Label(loop == nil ? "Resume" : "Pause",
                          systemImage: loop == nil ? "mic.fill" : "mic.slash.fill")
                        .font(.headline).padding(.horizontal, 28).frame(minHeight: 52)
                        .background(.white.opacity(0.10), in: Capsule())
                        .overlay(Capsule().stroke(.white.opacity(0.18)))
                }
            } else if !speech.running && lastAnswer == nil {
                Button("Back to chat") { end() }.frame(minHeight: 52)
            }
        }.padding(.bottom, 12)
    }
    private func play(_ text: String) {
        #if DEBUG
        if session.preview {
            let args = ProcessInfo.processInfo.arguments
            if args.contains("-fictional-no-output") { speech.testNoOutput(); return }
            if !args.contains("-fictional-device-speech") { speech.testPulse(); return }
        }
        #endif
        speech.read(text)
    }

    private func interact() {
        if speech.running {
            if loop != nil { speech.stop() }
            else { pause() }
        } else if phase == .paused && started { start() }
    }

    private func end() {
        closing = true
        pause()
        dismiss()
    }

    private func pause(_ reason: String = "") {
        generation = UUID()
        loop?.cancel()
        loop = nil
        speech.stop()
        mic.stop()
        mic.transcript = ""
        userLine = ""
        reply = ""
        stage = .paused
        notice = reason
        if let id = pending, let epoch = pendingEpoch, epoch == session.epoch, !session.preview,
           (uncertain && reason.isEmpty) || (chat?.busy == true && chat?.turns.last?.id == id) {
            stopping = true
            Task {
                defer { stopping = false }
                guard session.epoch == epoch, !session.locked else { return }
                do {
                    let fields = ["operation":"stop", "requestId":id, "threadId":thread]
                    let data = try await session.request("/api/assistant/chat", body: JSONEncoder().encode(fields))
                    guard session.epoch == epoch, !closing, !session.locked else { return }
                    let result = try JSONDecoder().decode(Chat.self, from: data)
                    guard result.turns.last?.id == id, !result.busy else { throw DeskError.uncertain }
                    update(result)
                    uncertain = false
                } catch {
                    if session.epoch == epoch { uncertain = true; notice = "Check this request in chat." }
                }
            }
        }
        pending = nil
        pendingEpoch = nil
    }

    private func current(_ token: UUID, _ epoch: UUID) -> Bool {
        !Task.isCancelled && generation == token && epoch == session.epoch && session.person != nil &&
        !session.locked && !session.inFullView && !closing && UIApplication.shared.applicationState == .active
    }

    private func start() {
        guard available, loop == nil, !mic.requesting, !speech.running, !settings, !closing,
              !session.locked, !session.inFullView, session.person != nil,
              UIApplication.shared.applicationState == .active else { return }
        let token = UUID(), epoch = session.epoch
        generation = token
        started = true
        notice = ""
        loop = Task { @MainActor in
            defer { if generation == token { pause(notice) } }
            do {
                while current(token, epoch) && available {
                    stage = .preparing
                    userLine = ""
                    reply = ""
                    let words = try await listen(token, epoch)
                    guard current(token, epoch), let words, available else { return }
                    stage = .thinking
                    let id = UUID().uuidString.lowercased()
                    pending = id
                    pendingEpoch = epoch
                    #if DEBUG
                    let submitted = ProcessInfo.processInfo.systemUptime
                    #endif
                    let answer = try await respond(words, id, token, epoch)
                    guard current(token, epoch) else { return }
                    pending = nil
                    pendingEpoch = nil
                    guard let answer, !answer.isEmpty, available else {
                        notice = chat?.turns.last?.waiting_action_id == nil
                            ? "Check the latest response in chat." : "This needs your review. Return to chat to check the details."
                        return
                    }
                    reply = answer
                    #if DEBUG
                    let received = ProcessInfo.processInfo.systemUptime
                    var timed = false
                    #endif
                    play(answer)
                    while speech.running {
                        #if DEBUG
                        if !timed, let output = speech.meter.firstSignalTime() {
                            timed = true
                            print("VOICE_TIMING request_to_complete_ms=\(Int((received-submitted)*1000)) complete_to_mixer_ms=\(Int((output-received)*1000))")
                        }
                        #endif
                        try await Task.sleep(for: .milliseconds(40))
                    }
                    guard current(token, epoch), speech.issue == nil else { return }
                    try await Task.sleep(for: .milliseconds(100))
                }
            } catch {
                if generation == token {
                    notice = "Voice stopped. Check the conversation before continuing."
                }
            }
        }
    }

    private func listen(_ token: UUID, _ epoch: UUID) async throws -> String? {
        var gate = VoiceBoundary()
        #if DEBUG
        if session.preview {
            guard sample < 2 else { notice = "Sample complete"; return nil }
            stage = .listening
            // A reopened history fixture waits for Pause without inventing
            // a third turn on the earlier conversation.
            if chat?.turns.last?.id == "one" {
                try await Task.sleep(for: .seconds(12))
                return nil
            }
            let line = chat?.voiceAgent == true ? "Prepare the sample email for review" :
                (sample == 0 ? "I’m preparing a handoff for Jeffrey. Give me one plain-English sentence confirming review the sample Tuesday at 2 Eastern and leave it unsent" : "Move it to Thursday at 3 and shorten it")
            userLine = line
            _ = gate.observe(line, level: 0.4, elapsed: 0)
            // Give the simulator time to inspect Listening before injecting silence.
            try await Task.sleep(for: .seconds(3))
            sample += 1
            return gate.observe(line, level: 0, elapsed: 1.2) == .submit ? line : nil
        }
        #endif
        mic.transcript = ""
        await mic.start()
        guard current(token, epoch) else { return nil }
        guard mic.recording else { notice = mic.notice ?? "Check microphone access and resume."; return nil }
        stage = .listening
        let began = ProcessInfo.processInfo.systemUptime
        while current(token, epoch) {
            guard mic.recording || mic.finalized else { notice = mic.notice ?? "Listening stopped. Nothing sent."; return nil }
            userLine = mic.transcript
            let elapsed = ProcessInfo.processInfo.systemUptime - began
            switch gate.observe(userLine, level: mic.meter.read(), elapsed: elapsed, final: mic.finalized) {
            case .listen: try await Task.sleep(for: .milliseconds(60))
            case .submit:
                mic.stop()
                return userLine.trimmingCharacters(in: .whitespacesAndNewlines)
            case .pause:
                notice = "No clear pause or words detected. Nothing sent."
                return nil
            }
        }
        return nil
    }

    private func respond(_ words: String, _ id: String, _ token: UUID, _ epoch: UUID) async throws -> String? {
        let expected = SpokenTurn(thread: thread, request: id)
        var state: Chat
        guard let operation = chat?.voiceOperation else { throw DeskError.denied }
        let fields = ["operation":operation, "requestId":id, "threadId":thread, "message":words]
        uncertain = true
        let data = try await session.request("/api/assistant/chat", body: JSONEncoder().encode(fields))
        state = try JSONDecoder().decode(Chat.self, from: data)
        for attempt in 0...45 {
            guard current(token, epoch), state.turns.last?.id == id else { throw DeskError.denied }
            update(state)
            uncertain = false
            if !state.busy {
                guard state.voiceOperation == operation else { return nil }
                return expected.response(in: state, threadID: thread)
            }
            guard state.voiceConversation == true, !state.viewer, state.connection?.paused == false else { return nil }
            guard attempt < 45 else { throw DeskError.unavailable }
            try await Task.sleep(for: .milliseconds(VoiceBoundary.pollDelay(attempt)))
            guard current(token, epoch) else { throw CancellationError() }
            state = try await session.get("/api/assistant/chat", query: [.init(name:"thread", value:thread)])
        }
        return nil
    }
}
