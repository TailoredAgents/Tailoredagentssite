import AVFAudio
import SwiftUI

final class VoiceLevel: @unchecked Sendable {
    private let lock = NSLock()
    private var signal = VisionSignal()
    private var last = 0.0
    #if DEBUG
    private var firstSignal: TimeInterval?
    func firstSignalTime() -> TimeInterval? {
        lock.lock()
        defer { lock.unlock() }
        return firstSignal
    }
    func heardSignal() -> Bool { firstSignalTime() != nil }
    #endif

    func sample(_ buffer: AVAudioPCMBuffer) {
        guard let first = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
        let count = Int(buffer.frameLength)
        let level = VisionSignal.rms(UnsafeBufferPointer(start: first, count: count))
        sample(level, duration: Double(count) / buffer.format.sampleRate)
    }

    func sample(_ level: Double, duration: TimeInterval) {
        guard lock.try() else { return }
        defer { lock.unlock() }
        #if DEBUG
        if firstSignal == nil && level > 0.003 { firstSignal = ProcessInfo.processInfo.systemUptime }
        #endif
        signal.update(rms: level, duration: duration)
        last = ProcessInfo.processInfo.systemUptime
    }

    func read() -> Double {
        lock.lock()
        defer { lock.unlock() }
        let gap = max(0, ProcessInfo.processInfo.systemUptime - last - 0.06)
        return signal.energy * exp(-gap / 0.14)
    }
}

// Render the device's system voice to memory. The meter observes the actual
// mixer output, never the faster-than-real-time synthesis callback.
@MainActor
final class VisionPlayback: ObservableObject {
    @Published private(set) var running = false
    @Published private(set) var speaking = false
    @Published private(set) var issue: String?
    #if DEBUG
    @Published private(set) var measured = false
    #endif
    private(set) var meter = VoiceLevel()
    private let synth = AVSpeechSynthesizer()
    private var engine: AVAudioEngine?
    private var player: AVAudioPlayerNode?
    private var watchdog: Task<Void, Never>?
    private var generation = UUID()
    private var outstanding = 0
    private var finished = false

    #if DEBUG
    // Exercise the same player, mixer tap and interrupt path without a microphone,
    // external service, saved media or reliance on installed simulator voices.
    func testNoOutput() {
        stop()
        running = true
        end(generation)
    }

    func testPulse() {
        stop()
        issue = nil
        running = true
        meter = VoiceLevel()
        let samples: [Float] = (0..<24000).map { index in
            let t = Double(index)/24000
            let window = max(0.0, sin(4 * Double.pi * t))
            return Float(0.11 * window * sin(2 * Double.pi * 184 * t))
        }
        let ticket = generation
        for _ in 0..<12 { enqueue(samples, rate: 24000, ticket: ticket) }
        end(ticket)
    }
    #endif

    func read(_ message: String) {
        stop()
        issue = nil
        let words = message.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words.isEmpty else { return }
        let ticket = generation
        running = true
        meter = VoiceLevel()
        let line = AVSpeechUtterance(string: String(words.prefix(6000)))
        line.voice = AVSpeechSynthesisVoice(language: AVSpeechSynthesisVoice.currentLanguageCode())
        line.rate = AVSpeechUtteranceDefaultSpeechRate
        if words.count > 6000 { issue = "Reading the first 6,000 characters. The full reply is in the chat." }
        watchdog = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(10)) } catch { return }
            guard let self, self.generation == ticket, !self.speaking else { return }
            self.fail()
        }
        synth.write(line, toBufferCallback: Self.receive(self, ticket))
    }

    // The system may deliver either integer or floating point mono speech.
    // Copy each block before the synthesis callback returns.
    nonisolated private static func receive(_ owner: VisionPlayback, _ ticket: UUID) -> (AVAudioBuffer) -> Void {
        { [weak owner] audio in
            guard let block = audio as? AVAudioPCMBuffer, block.frameLength > 0 else {
                DispatchQueue.main.async { owner?.end(ticket) }
                return
            }
            let count = Int(block.frameLength)
            guard block.format.channelCount == 1, block.format.sampleRate > 0 else {
                DispatchQueue.main.async { owner?.failIfCurrent(ticket) }
                return
            }
            let samples: [Float]
            if let data = block.floatChannelData?[0] {
                samples = Array(UnsafeBufferPointer(start: data, count: count))
            } else if let data = block.int16ChannelData?[0] {
                samples = (0..<count).map { Float(data[$0]) / 32768 }
            } else {
                DispatchQueue.main.async { owner?.failIfCurrent(ticket) }
                return
            }
            let rate = block.format.sampleRate
            DispatchQueue.main.async { owner?.enqueue(samples, rate: rate, ticket: ticket) }
        }
    }

    private func enqueue(_ samples: [Float], rate: Double, ticket: UUID) {
        guard ticket == generation, running, !finished else { return }
        let count = AVAudioFrameCount(samples.count)
        guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1),
              let chunk = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: count),
              let output = chunk.floatChannelData?[0] else { fail(); return }
        chunk.frameLength = count
        samples.withUnsafeBufferPointer { source in
            if let base = source.baseAddress { output.update(from: base, count: samples.count) }
        }
        if engine == nil {
            do {
                let audio = AVAudioSession.sharedInstance()
                try audio.setCategory(.playback, mode: .spokenAudio)
                try audio.setActive(true)
                let graph = AVAudioEngine()
                let node = AVAudioPlayerNode()
                guard graph.outputNode.outputFormat(forBus: 0).sampleRate > 0 else { throw DeskError.unavailable }
                graph.attach(node)
                graph.connect(node, to: graph.mainMixerNode, format: format)
                let level = meter
                graph.mainMixerNode.installTap(onBus: 0, bufferSize: 1024, format: nil, block: Self.observe(level))
                self.engine = graph
                self.player = node
                try graph.start()
            } catch { fail(); return }
        }
        guard let player, let engine, engine.isRunning,
              player.outputFormat(forBus: 0).sampleRate == rate else { fail(); return }
        outstanding += 1
        player.scheduleBuffer(chunk, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            Task { @MainActor in self?.played(ticket) }
        }
        if !speaking {
            player.play()
            speaking = true
            watchdog?.cancel()
            watchdog = Task { [weak self] in
                while !Task.isCancelled {
                    do { try await Task.sleep(for: .seconds(2)) } catch { return }
                    guard let self, self.generation == ticket else { return }
                    if self.engine?.isRunning != true || self.outstanding == 0 { self.fail(); return }
                }
            }
        }
    }

    nonisolated static func observe(_ meter: VoiceLevel) -> AVAudioNodeTapBlock {
        { buffer, _ in meter.sample(buffer) }
    }

    private func end(_ ticket: UUID) {
        guard generation == ticket else { return }
        finished = true
        if outstanding == 0 {
            if speaking { stop() } else { fail() }
        }
    }

    private func played(_ ticket: UUID) {
        guard generation == ticket else { return }
        outstanding -= 1
        if finished && outstanding == 0 { stop() }
    }

    private func failIfCurrent(_ ticket: UUID) {
        if ticket == generation { fail() }
    }

    private func fail() {
        stop()
        issue = "Voice unavailable. You can still read the reply here."
    }

    func stop() {
        guard running else { return }
        #if DEBUG
        measured = meter.heardSignal()
        #endif
        generation = UUID()
        watchdog?.cancel()
        synth.stopSpeaking(at: .immediate)
        player?.stop()
        engine?.mainMixerNode.removeTap(onBus: 0)
        engine?.stop()
        player = nil
        engine = nil
        finished = false
        outstanding = 0
        running = false
        speaking = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
