import SwiftUI

enum VisionSetup {
    case text, voice
    var disclosure: String {
        "New access lets Vision read your permitted work, personal context, preferences and routines. It can’t open customer inboxes, make changes or send messages. Existing access stays unchanged. Chat uses your company allowance." +
        (self == .voice ? " Your iPhone listens until you pause or close. Only text goes to Vision." : "")
    }
}

struct VisionAccess: View {
    let chat: Chat
    @Binding var setup: VisionSetup?
    let recheck: () async -> Void
    @EnvironmentObject private var session: NativeSession

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Let’s get started").font(.title2.bold())
            Text(chat.budgetBlocked ? "Check your Vision allowance in Conversation options." :
                 "Tap the phone icon above to talk, or set up text chat for this sign-in.")
                .foregroundStyle(.secondary)
            Button("Set up text chat") { setup = .text }.frame(minHeight: 44)
            Button("Check existing access") { Task { await recheck() } }.frame(minHeight: 44)
        }
        .disabled(session.person?.viewer != false || !chat.canConnect)
        .padding(.vertical, 20)
    }
}

struct VisionTaskReply: View {
    let chat: Chat
    let thread: String
    let update: (Chat) -> Void
    @EnvironmentObject private var session: NativeSession
    @State private var answer = ""
    @State private var review = false
    @State private var pending = false
    @State private var uncertain = false
    @State private var notice: String?
    private var turn: String { chat.turns.last?.id ?? "" }
    private var needsReply: Bool { chat.turns.last?.status == "waiting_input" }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let notice { Text(notice).foregroundStyle(Ink.amber) }
            if uncertain {
                Button("Check task status") { Task { await check() } }.frame(minHeight: 44)
            } else {
                if needsReply {
                    TextField("Answer Vision", text: $answer, axis: .vertical)
                        .lineLimit(1...5).textFieldStyle(.roundedBorder)
                    if answer.utf16.count > 2000 { Text("Shorten your answer to 2,000 characters.").foregroundStyle(Ink.amber) }
                }
                Button(needsReply ? "Reply and resume" : "Resume task") { review = true }
                    .frame(minHeight: 44)
                    .disabled(session.preview || session.person?.viewer != false ||
                              VisionContinuation(chat, thread: thread, turn: turn, answer: answer) == nil)
                    .confirmationDialog("Resume this task with its existing permissions and allowance?", isPresented: $review, titleVisibility: .visible) {
                        Button("Resume with Vision") { Task { await resume() } }
                    } message: {
                        Text("Vision can continue work and take previously authorized actions. \(answer)")
                    }
            }
        }.disabled(pending)
    }

    private func latest() async throws -> Chat {
        try await session.get("/api/assistant/chat", query: [.init(name: "thread", value: thread)])
    }

    private func check() async {
        guard !pending else { return }
        pending = true
        defer { pending = false }
        do {
            let result = try await latest()
            if result.turns.last?.id == turn && result.turns.last?.status == chat.turns.last?.status {
                notice = "The task still shows its previous status. Check its activity before trying again."
            }
            update(result)
        } catch { notice = error.localizedDescription }
    }

    private func resume() async {
        guard !pending, !uncertain, !session.preview, session.person?.viewer == false else { return }
        pending = true
        defer { pending = false }
        let epoch = session.epoch
        do {
            let state = try await latest()
            guard epoch == session.epoch, !session.locked, !session.inFullView, !Task.isCancelled else { return }
            guard state.turns.last?.status == chat.turns.last?.status,
                  state.turns.last?.assistant_message == chat.turns.last?.assistant_message,
                  state.connection?.mode == chat.connection?.mode,
                  let request = VisionContinuation(state, thread: thread, turn: turn, answer: answer) else {
                notice = "This task changed. Check the latest message."
                update(state)
                return
            }
            uncertain = true
            let data = try await session.request("/api/assistant/chat", body: JSONEncoder().encode(request))
            let result = try JSONDecoder().decode(Chat.self, from: data)
            guard epoch == session.epoch else { return }
            update(result)
        } catch {
            notice = uncertain ? "Resume unconfirmed. Check this thread before continuing." : error.localizedDescription
        }
    }
}
