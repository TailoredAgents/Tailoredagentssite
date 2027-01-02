import Foundation

enum LiveFault: Error { case invalid, overflow, unavailable }

enum LiveWire {
    static func request(cookie: Data) throws -> URLRequest {
        guard let value = String(data: cookie, encoding: .utf8), !value.isEmpty,
              !value.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains) else { throw LiveFault.invalid }
        var request = URLRequest(url: URL(string: "wss://www.tailoredagents.com/api/assistant/live")!)
        request.httpShouldHandleCookies = false
        request.setValue("https://www.tailoredagents.com", forHTTPHeaderField: "Origin")
        request.setValue("1", forHTTPHeaderField: "X-TA-Voice")
        request.setValue(value, forHTTPHeaderField: "Cookie")
        return request
    }

    static func start(thread: String, consent: Bool) throws -> String {
        guard consent, let id = UUID(uuidString: thread) else { throw LiveFault.invalid }
        return #"{"type":"start","threadId":"\#(id.uuidString.lowercased())","requestId":"\#(UUID().uuidString.lowercased())","consent":true}"#
    }

    static let stop = #"{"type":"stop"}"#
    static func position(_ generation: UInt32, samples: Int, interrupt: Bool) -> String {
        let type = interrupt ? "interrupt" : "played"
        return #"{"type":"\#(type)","generation":\#(generation),"playedMs":\#(samples / 24)}"#
    }

    struct Event: Decodable {
        let type: String
        let generation: UInt32
    }
}

// A call owns exactly one instance. All counters are mono 24 kHz samples.
// The source node never waits on a producer or allocates an output buffer.
final class LiveMedia: @unchecked Sendable {
    private enum Phase { case waiting, ready, interrupting, muted, ended }
    private let lock = NSLock()
    private var phase = Phase.waiting
    private var generation: UInt32 = 0
    private var output = [Float](repeating: 0, count: 48_000)
    private var read = 0, queued = 0, rendered = 0, reported = 0
    private var first: TimeInterval?
    private var input = Data()
    private var cutoff: String?
    private var overloaded = false

    var captureGeneration: UInt32? {
        lock.withLock { phase == .ready || phase == .muted ? generation : nil }
    }

    var firstRender: TimeInterval? { lock.withLock { first } }
    var hasOutput: Bool { lock.withLock { queued > 0 } }

    private func purge() {
        read = 0
        queued = 0
        rendered = 0
        reported = 0
        input.removeAll(keepingCapacity: true)
        first = nil
    }

    func fail() { lock.withLock { overloaded = true } }

    func stop() {
        lock.withLock {
            phase = .ended
            cutoff = nil
            purge()
        }
    }

    // A server-side interruption can also initiate a new generation.
    func signal(_ text: String) throws -> Bool {
        guard text.utf8.count <= 128 else { throw LiveFault.invalid }
        let event = try JSONDecoder().decode(LiveWire.Event.self, from: Data(text.utf8))
        return try lock.withLock {
            guard phase != .ended else { throw LiveFault.invalid }
            if event.generation < generation { return false }
            switch event.type {
            case "ready":
                guard event.generation == generation, phase == .waiting || phase == .muted else { throw LiveFault.invalid }
                let initial = phase == .waiting
                phase = .ready
                return initial
            case "muted":
                guard (phase == .ready || phase == .interrupting), generation < .max,
                      event.generation == generation + 1 else { throw LiveFault.invalid }
                generation = event.generation
                phase = .muted
                cutoff = nil
                purge()
                return false
            default: throw LiveFault.invalid
            }
        }
    }

    func interrupt() {
        lock.withLock {
            guard phase == .ready else { return }
            cutoff = LiveWire.position(generation, samples: rendered, interrupt: true)
            phase = .interrupting
            purge()
        }
    }

    func capture(_ pcm: UnsafeRawBufferPointer, generation ticket: UInt32) {
        lock.withLock {
            guard generation == ticket, phase == .ready || phase == .muted else { return }
            guard pcm.count % 2 == 0, pcm.count <= 12_000 - input.count else { overloaded = true; return }
            input.append(contentsOf: pcm)
        }
    }

    // A single writer serializes controls and bounded 20 ms microphone frames.
    func next() throws -> URLSessionWebSocketTask.Message? {
        try lock.withLock {
            if overloaded { throw LiveFault.overflow }
            if let cutoff {
                self.cutoff = nil
                return .string(cutoff)
            }
            if phase == .ready, rendered / 24 > reported / 24, rendered - reported >= 2400 || queued == 0 {
                reported = rendered
                return .string(LiveWire.position(generation, samples: rendered, interrupt: false))
            }
            guard (phase == .ready || phase == .muted), input.count >= 960 else { return nil }
            var number = generation.bigEndian
            var frame = withUnsafeBytes(of: &number) { Data($0) }
            frame.append(input.prefix(960))
            input.removeFirst(960)
            return .data(frame)
        }
    }

    func receive(_ frame: Data) throws {
        guard (6...98_308).contains(frame.count), frame.count.isMultiple(of: 2) else { throw LiveFault.invalid }
        try frame.withUnsafeBytes { (bytes: UnsafeRawBufferPointer) in
            let ticket = UInt32(bigEndian: bytes.loadUnaligned(as: UInt32.self))
            try lock.withLock {
                guard phase == .ready, ticket == generation else { return }
                let count = (bytes.count - 4) / 2
                guard count <= output.count - queued else { throw LiveFault.overflow }
                var index = (read + queued) % output.count
                for offset in stride(from: 4, to: bytes.count, by: 2) {
                    let raw = bytes.loadUnaligned(fromByteOffset: offset, as: Int16.self)
                    output[index] = Float(Int16(littleEndian: raw)) / 32768
                    index += 1
                    if index == output.count { index = 0 }
                }
                queued += count
            }
        }
    }

    @discardableResult
    func render(_ buffer: UnsafeMutableBufferPointer<Float>, at time: TimeInterval) -> Double {
        buffer.update(repeating: 0)
        guard lock.try() else { return 0 }
        defer { lock.unlock() }
        guard phase == .ready, queued > 0 else { return 0 }
        let count = min(queued, buffer.count)
        var power = 0.0
        for i in 0..<count {
            let value = output[read]
            buffer[i] = value
            power += Double(value * value)
            read += 1
            if read == output.count { read = 0 }
        }
        queued -= count
        rendered += count
        let rms = sqrt(power / Double(max(1, count)))
        if first == nil && rms > 0.003 { first = time }
        return rms
    }
}
