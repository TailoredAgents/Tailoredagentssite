import SwiftUI
import Speech
import AVFAudio

// Only the user's tap can start capture. No audio file, server upload or playback.
@MainActor
final class NativeDictation: ObservableObject {
    @Published var recording = false
    @Published var requesting = false
    @Published var transcript = ""
    @Published var notice: String?
    private(set) var finalized = false
    private(set) var meter = VoiceLevel()
    private let engine = AVAudioEngine()
    private var recognition: SFSpeechRecognitionTask?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var timeout: Task<Void, Never>?
    private var generation = UUID()
    private var installed = false

    func start() async {
        guard !requesting, !recording else { return }
        let ticket = UUID()
        generation = ticket
        requesting = true
        finalized = false
        notice = nil
        defer { requesting = false }
        guard let recognizer = SFSpeechRecognizer(), recognizer.supportsOnDeviceRecognition else {
            notice = "On-device dictation is unavailable for this language. Try the keyboard."
            return
        }
        let speech: SFSpeechRecognizerAuthorizationStatus = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
        guard ticket == generation, !Task.isCancelled, speech == .authorized,
              await AVAudioApplication.requestRecordPermission(), ticket == generation else {
            if ticket == generation { notice = "Check microphone and speech access in Settings." }
            return
        }
        // Permission completion can arrive before iOS returns the app to active.
        for _ in 0..<20 where UIApplication.shared.applicationState != .active {
            guard ticket == generation, !Task.isCancelled else { return }
            do { try await Task.sleep(for: .milliseconds(50)) } catch { return }
        }
        guard ticket == generation, !Task.isCancelled, UIApplication.shared.applicationState == .active else { return }
        do {
            let audio = AVAudioSession.sharedInstance()
            try audio.setCategory(.record, mode: .measurement)
            try audio.setActive(true)
            recording = true
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else { throw DeskError.unavailable }
            let stream = SFSpeechAudioBufferRecognitionRequest()
            stream.requiresOnDeviceRecognition = true
            stream.shouldReportPartialResults = true
            request = stream
            meter = VoiceLevel()
            input.installTap(onBus: 0, bufferSize: 1024, format: format, block: Self.receive(stream, meter))
            installed = true
            engine.prepare()
            try engine.start()
            recognition = recognizer.recognitionTask(with: stream) { [weak self] result, error in
                let text = result?.bestTranscription.formattedString
                let final = result?.isFinal == true && error == nil
                let finished = final || error != nil
                Task { @MainActor in
                    guard let self, self.generation == ticket else { return }
                    if let text { self.transcript = text }
                    if finished {
                        self.finalized = final
                        if self.transcript.isEmpty { self.notice = "No words captured. Try again." }
                        self.stop()
                    }
                }
            }
            timeout = Task { [weak self] in
                do { try await Task.sleep(for: .seconds(55)) } catch { return }
                self?.stop()
            }
        } catch {
            stop()
            notice = "Couldn’t start the microphone. Try keyboard dictation."
        }
    }

    nonisolated private static func receive(_ stream: SFSpeechAudioBufferRecognitionRequest, _ meter: VoiceLevel) -> AVAudioNodeTapBlock {
        { buffer, _ in
            meter.sample(buffer)
            stream.append(buffer)
        }
    }

    func stop() {
        generation = UUID()
        timeout?.cancel()
        guard recording || installed || request != nil else { return }
        engine.stop()
        if installed { engine.inputNode.removeTap(onBus: 0); installed = false }
        request?.endAudio()
        request = nil
        recognition?.cancel()
        recognition = nil
        recording = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
