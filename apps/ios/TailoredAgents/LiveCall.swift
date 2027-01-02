import AVFAudio
import SwiftUI

@MainActor
private final class LiveCall: ObservableObject {
    enum State { case consent, connecting, listening, speaking, ended }
    @Published private(set) var state = State.consent
    @Published private(set) var reason = ""
    let audio = LiveAudio()
    private let media = LiveMedia()
    private var socket: URLSessionWebSocketTask?
    private var reader: Task<Void, Never>?
    private var writer: Task<Void, Never>?
    private var monitor: Task<Void, Never>?
    private var permission = false
    private var lastPong = 0.0
    private var started = false
    var active: Bool { state == .listening || state == .speaking }

    func begin(_ session: NativeSession, chat: Chat?, thread: String, attempting: @escaping () -> Void) {
        guard state == .consent, session.offersLiveAudio(chat, thread: thread),
              UIApplication.shared.applicationState == .active else { return }
        let ticket = session.epoch
        state = .connecting
        reader = Task {
            do {
                if !session.preview {
                    permission = true
                    let granted = await AVAudioApplication.requestRecordPermission()
                    for _ in 0..<20 where UIApplication.shared.applicationState != .active {
                        try await Task.sleep(for: .milliseconds(50))
                    }
                    permission = false
                    guard granted else { end("Allow microphone access in Settings to use live voice."); return }
                }
                try check(session, ticket)
                let ws = try await session.liveSocket(chat, thread: thread, ticket: ticket)
                try check(session, ticket)
                let start = try LiveWire.start(thread: thread, consent: true)
                socket = ws
                ws.maximumMessageSize = 98_308
                attempting()
                ws.resume()
                watch(ws)
                try await ws.send(.string(start))
                while !Task.isCancelled && state != .ended {
                    let message = try await ws.receive()
                    try check(session, ticket)
                    switch message {
                    case .string(let text):
                        if try media.signal(text) {
                            let readyAt = ProcessInfo.processInfo.systemUptime
                            try audio.start(media, synthetic: session.preview)
                            started = true
                            state = .listening
                            write(ws, session, ticket, readyAt)
                        } else if media.captureGeneration != nil && !media.hasOutput {
                            state = .listening
                        }
                    case .data(let bytes): try media.receive(bytes)
                    @unknown default: throw LiveFault.invalid
                    }
                }
            } catch { lost() }
        }
    }

    private func check(_ session: NativeSession, _ ticket: UUID) throws {
        guard !Task.isCancelled, state != .ended, session.epoch == ticket, session.person?.viewer == false,
              !session.locked, !session.inFullView, UIApplication.shared.applicationState == .active else {
            throw CancellationError()
        }
    }

    private func watch(_ ws: URLSessionWebSocketTask) {
        lastPong = ProcessInfo.processInfo.systemUptime
        monitor = Task {
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(2)) } catch { return }
                let age = ProcessInfo.processInfo.systemUptime - lastPong
                guard age < 6 else { lost(); return }
                if started {
                    ws.sendPing { [weak self] error in
                        Task { @MainActor in
                            if error == nil { self?.lastPong = ProcessInfo.processInfo.systemUptime }
                            else { self?.lost() }
                        }
                    }
                }
            }
        }
    }

    private func write(_ ws: URLSessionWebSocketTask, _ session: NativeSession, _ ticket: UUID, _ readyAt: TimeInterval) {
        writer = Task {
            #if DEBUG
            var measured = false
            #endif
            do {
                while !Task.isCancelled {
                    try check(session, ticket)
                    if let message = try media.next() {
                        try await ws.send(message)
                        continue
                    }
                    #if DEBUG
                    if !measured, let first = media.firstRender {
                        measured = true
                        print("LIVE_AUDIO ready_to_first_render_ms=\(Int((first - readyAt) * 1000)) synthetic=\(session.preview)")
                    }
                    #endif
                    let speaking = media.firstRender != nil && (media.hasOutput || audio.output.read() > 0.025)
                    if speaking != (state == .speaking) { state = speaking ? .speaking : .listening }
                    try await Task.sleep(for: .milliseconds(10))
                }
            } catch { lost() }
        }
    }

    func interrupt() {
        guard active else { return }
        media.interrupt()
        state = .listening
    }

    func resign() {
        if state != .consent && !permission { end("Live voice stopped when Vision left the foreground.") }
    }

    private func lost() {
        end("Live voice disconnected. Check this chat for work or reviews before starting another call.")
    }

    func end(_ message: String = "") {
        guard state != .ended else { return }
        media.stop()
        audio.stop()
        state = .ended
        reason = message
        // Cancelling a suspended URLSession receive may close the socket
        // immediately. Finish the stop frame first when a socket exists.
        if socket == nil { reader?.cancel() }
        writer?.cancel()
        monitor?.cancel()
        reader = nil
        writer = nil
        monitor = nil
        guard let ws = socket else { return }
        socket = nil
        // Never wait for the network to silence the phone. A closed transport
        // may lose stop, so always reconcile the original thread on dismissal.
        Task {
            try? await ws.send(.string(LiveWire.stop))
            ws.cancel(with: .normalClosure, reason: nil)
        }
        Task {
            try? await Task.sleep(for: .milliseconds(350))
            if ws.state != .completed { ws.cancel() }
        }
    }
}

struct LiveRoom: View {
    let thread: String
    let chat: Chat?
    @Binding var uncertain: Bool
    let local: () -> Void
    @StateObject private var call = LiveCall()
    @EnvironmentObject private var session: NativeSession
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize

    private var phase: VoicePhase {
        switch call.state {
        case .consent: .idle
        case .connecting: .preparing
        case .listening: .listening
        case .speaking: .speaking
        case .ended: .paused
        }
    }

    private var title: String {
        switch call.state {
        case .consent: "Live voice"
        case .connecting: "Connecting…"
        case .ended: "Call ended"
        default: phase.rawValue
        }
    }

    private var detail: String {
        switch call.state {
        case .consent:
            session.preview ? "Simulator only. Synthetic audio stays on this Mac." :
                "For this call, Tailored Agents streams your microphone to OpenAI through Vision. This uses your workspace allowance. Review proposed changes in this chat."
        case .ended: call.reason
        case .connecting: "Waiting for Vision"
        case .listening: "Microphone on"
        case .speaking: "Tap the ring to interrupt"
        }
    }

    var body: some View {
        GeometryReader { size in
            let diameter = min(size.size.width * 0.94, size.size.height * (typeSize.isAccessibilitySize ? 0.29 : 0.46))
            VStack(spacing: 12) {
                Text("VISION").tracking(5).font(.system(size: 15, weight: .semibold, design: .rounded)).frame(height: 44)
                Spacer(minLength: 0)
                let ring = VoiceRing(meter: phase == .speaking ? call.audio.output : call.audio.input, phase: phase)
                    .frame(width: diameter, height: diameter).contentShape(Circle())
                if call.state == .speaking {
                    Button { call.interrupt() } label: { ring }.buttonStyle(.plain).accessibilityLabel("Interrupt")
                } else { ring.accessibilityHidden(true) }
                ScrollView {
                    VStack(spacing: 12) {
                        Text(title).font(.system(.title, design: .rounded, weight: .semibold))
                        Text(detail).font(.body).foregroundStyle(.white.opacity(0.84))
                        if call.state == .consent {
                            Button("Start live voice") {
                                call.begin(session, chat: chat, thread: thread) { uncertain = true }
                            }.buttonStyle(.borderedProminent).controlSize(.large).tint(.cyan).foregroundStyle(.black)
                        }
                        if call.state == .consent || (call.state == .ended && !uncertain) {
                            Button("Use local speech") { call.end(); local() }.frame(minHeight: 44)
                            Text("Audio stays on your iPhone. Pauses send text to Vision.").font(.footnote).foregroundStyle(.secondary)
                        }
                    }.padding(.horizontal, 26).frame(maxWidth: .infinity)
                }
                Button { close() } label: {
                    Image(systemName: "phone.down.fill").font(.title2).frame(width: 66, height: 56)
                        .background(.red, in: Capsule())
                }.accessibilityLabel(call.state == .ended ? "Return to chat" : "End conversation").padding(.bottom, 12)
            }.frame(width: size.size.width, height: size.size.height)
        }
        .background(LinearGradient(colors: [Color(white: 0.055), .black], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
        .foregroundStyle(.white).multilineTextAlignment(.center)
        .onChange(of: session.epoch) { _, _ in close() }
        .onChange(of: session.tab) { _, _ in close() }
        .onChange(of: session.locked) { _, locked in if locked { close() } }
        .onChange(of: session.inFullView) { _, full in if full { close() } }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in call.resign() }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification)) { _ in close() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)) { _ in close() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.mediaServicesWereResetNotification)) { _ in close() }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)) { note in
            if let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
               reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { close() }
        }
        .onDisappear { call.end() }
    }

    private func close() {
        call.end()
        dismiss()
    }
}
