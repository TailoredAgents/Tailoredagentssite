import AVFAudio
import Foundation

// AVAudioEngine owns the tap. Keep the converter state across callbacks but
// discard its resampling history when the server advances the generation.
private final class LiveCapture: @unchecked Sendable {
    let converter: AVAudioConverter
    let output: AVAudioFormat
    let media: LiveMedia
    let level: VoiceLevel
    private var generation: UInt32?

    init(_ format: AVAudioFormat, media: LiveMedia, level: VoiceLevel) throws {
        guard format.channelCount > 0, format.sampleRate > 0,
              let pcm = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 24000, channels: 1, interleaved: false),
              let codec = AVAudioConverter(from: format, to: pcm) else { throw LiveFault.unavailable }
        output = pcm
        converter = codec
        self.media = media
        self.level = level
    }

    func accept(_ input: AVAudioPCMBuffer) {
        guard let ticket = media.captureGeneration, input.frameLength > 0 else { return }
        if ticket != generation { converter.reset(); generation = ticket }
        let size = ceil(Double(input.frameLength) * 24000 / input.format.sampleRate) + 64
        guard size <= 6000, let buffer = AVAudioPCMBuffer(pcmFormat: output, frameCapacity: UInt32(size)) else {
            media.fail()
            return
        }
        var used = false
        var error: NSError?
        let result = converter.convert(to: buffer, error: &error) { _, status in
            if used { status.pointee = .noDataNow; return nil }
            used = true
            status.pointee = .haveData
            return input
        }
        guard result != .error, let samples = buffer.int16ChannelData?[0] else { media.fail(); return }
        level.sample(input)
        media.capture(UnsafeRawBufferPointer(start: samples, count: Int(buffer.frameLength) * 2), generation: ticket)
    }
}

@MainActor
final class LiveAudio {
    let input = VoiceLevel(), output = VoiceLevel()
    private var engine: AVAudioEngine?
    private var installed = false
    private var activated = false
    #if DEBUG && targetEnvironment(simulator)
    private var sample: Task<Void, Never>?
    #endif

    nonisolated private static func sink(_ media: LiveMedia, _ level: VoiceLevel) -> AVAudioSourceNodeRenderBlock {
        { _, _, count, list in
            let buffers = UnsafeMutableAudioBufferListPointer(list)
            guard let data = buffers.first?.mData else { return -1 }
            let samples = UnsafeMutableBufferPointer(start: data.assumingMemoryBound(to: Float.self), count: Int(count))
            let rms = media.render(samples, at: ProcessInfo.processInfo.systemUptime)
            level.sample(rms, duration: Double(count) / 24000)
            return 0
        }
    }

    nonisolated private static func tap(_ capture: LiveCapture) -> AVAudioNodeTapBlock {
        { buffer, _ in capture.accept(buffer) }
    }

    func start(_ media: LiveMedia, synthetic: Bool) throws {
        guard engine == nil, let format = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1) else {
            throw LiveFault.unavailable
        }
        let audio = AVAudioSession.sharedInstance()
        if synthetic {
            try audio.setCategory(.playback, mode: .default)
        } else {
            try audio.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
            try audio.setPreferredIOBufferDuration(0.01)
        }
        try audio.setActive(true)
        activated = true
        let graph = AVAudioEngine()
        engine = graph
        if !synthetic {
            let mic = graph.inputNode
            try mic.setVoiceProcessingEnabled(true)
            guard mic.isVoiceProcessingEnabled else { throw LiveFault.unavailable }
            let hardware = mic.outputFormat(forBus: 0)
            let capture = try LiveCapture(hardware, media: media, level: input)
            mic.installTap(onBus: 0, bufferSize: 480, format: hardware, block: Self.tap(capture))
            installed = true
        }
        let source = AVAudioSourceNode(format: format, renderBlock: Self.sink(media, output))
        graph.attach(source)
        graph.connect(source, to: graph.mainMixerNode, format: format)
        graph.prepare()
        try graph.start()
        #if DEBUG && targetEnvironment(simulator)
        if synthetic {
            // Same converter and render node. No microphone or Speech framework.
            let capture = try LiveCapture(format, media: media, level: input)
            guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 480) else { throw LiveFault.unavailable }
            buffer.frameLength = 480
            for i in 0..<480 { buffer.floatChannelData![0][i] = 0.08 * sin(Float(i) * .pi / 40) }
            sample = Task {
                while !Task.isCancelled {
                    capture.accept(buffer)
                    try? await Task.sleep(for: .milliseconds(20))
                }
            }
        }
        #endif
    }

    func stop() {
        #if DEBUG && targetEnvironment(simulator)
        sample?.cancel()
        sample = nil
        #endif
        if installed { engine?.inputNode.removeTap(onBus: 0); installed = false }
        engine?.stop()
        engine = nil
        if activated {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            activated = false
        }
    }
}
