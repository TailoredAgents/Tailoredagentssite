import Foundation

// A bounded measurement only. Never retain microphone or playback buffers.
struct VisionSignal {
    private(set) var energy = 0.0

    static func rms(_ samples: UnsafeBufferPointer<Float>) -> Double {
        guard !samples.isEmpty else { return 0 }
        var sum = 0.0
        for sample in samples {
            let x = Double(sample)
            sum += x * x
        }
        return sum.isFinite ? min(1, sqrt(sum / Double(samples.count))) : 0
    }

    mutating func update(rms: Double, duration: TimeInterval) {
        let target = min(1, sqrt(max(0, rms - 0.003) * 7))
        let tau = target > energy ? 0.034 : 0.15
        energy += (target - energy) * (1 - exp(-duration / tau))
    }
}

// One user-confirmed request can trigger at most one readout. Never speak a
// historical reply when opening a thread, switching users or resuming the app.
struct SpokenTurn {
    let thread: String
    let request: String
    func response(in chat: Chat, threadID: String) -> String? {
        guard thread == threadID, let turn = chat.turns.last, turn.id == request,
              turn.status == "completed", turn.waiting_action_id == nil else { return nil }
        return turn.assistant_message
    }
}


// Require actual input and stable words. Never submit on error, noise or timeout.
struct VoiceBoundary {
    enum Decision { case listen, submit, pause }
    private var words = ""
    private var heard = false
    private var lastChange: TimeInterval = 0
    mutating func observe(_ text: String, level: Double, elapsed: TimeInterval, final: Bool = false) -> Decision {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if elapsed >= 50 || clean.utf16.count > 2000 { return .pause }
        if level > 0.105 { heard = true; lastChange = elapsed }
        if clean != words { words = clean; lastChange = elapsed }
        guard heard && !clean.isEmpty else { return final || elapsed >= 12 ? .pause : .listen }
        return final || elapsed - lastChange >= 1.15 ? .submit : .listen
    }
}
