import AVFoundation
import ExpoModulesCore
import Speech

/**
 * Hears sets logged by voice during a workout. iPhone only, on iOS 26 and later: Apple's SpeechAnalyzer,
 * on the phone, which heard gym phrases in gym noise better than the older SFSpeechRecognizer and doesn't
 * need the speech recognition permission, only the microphone. Android uses expo-speech-recognition.
 */
public class VoiceLogModule: Module {
  /** A `VoiceListener` while one is running; `Any` as the type exists only on iOS 26. */
  private var listener: Any?

  public func definition() -> ModuleDefinition {
    Name("VoiceLog")
    Events("onHeard")

    // Whether this iPhone can hear in English at all.
    AsyncFunction("isAvailable") { () async -> Bool in
      guard #available(iOS 26.0, *) else { return false }
      return await VoiceListener.locale() != nil
    }

    // Asks for the microphone and fetches the speech model if it isn't on the phone: "ready" once both are
    // there, "denied" when the microphone was refused, which only Settings can change, else "unavailable".
    AsyncFunction("prepare") { () async -> String in
      guard #available(iOS 26.0, *) else { return "unavailable" }
      guard await AVAudioApplication.requestRecordPermission() else { return "denied" }
      return await VoiceListener.install() ? "ready" : "unavailable"
    }

    AsyncFunction("start") { () async throws in
      guard #available(iOS 26.0, *) else { return }
      if self.listener != nil { return }
      let listener = await VoiceListener { [weak self] text in
        self?.sendEvent("onHeard", ["text": text])
      }
      self.listener = listener
      do {
        try await listener.start()
      } catch {
        self.listener = nil
        await listener.stop()
        throw error
      }
    }

    AsyncFunction("stop") { () async in
      guard #available(iOS 26.0, *), let listener = self.listener as? VoiceListener else { return }
      self.listener = nil
      await listener.stop()
    }

    OnDestroy {
      guard #available(iOS 26.0, *), let listener = self.listener as? VoiceListener else { return }
      self.listener = nil
      Task { await listener.stop() }
    }
  }
}

@available(iOS 26.0, *)
@MainActor
final class VoiceListener {
  private let onHeard: @Sendable (String) -> Void
  private let engine = AVAudioEngine()
  private var analyzer: SpeechAnalyzer?
  private var input: AsyncStream<AnalyzerInput>.Continuation?
  private var results: Task<Void, Never>?
  private var format: AVAudioFormat?
  private var observers: [NSObjectProtocol] = []

  init(onHeard: @escaping @Sendable (String) -> Void) {
    self.onHeard = onHeard
  }

  /** The phone's own English if it's one the analyzer has, else American English; nil when it has none. */
  nonisolated static func locale() async -> Locale? {
    guard SpeechTranscriber.isAvailable else { return nil }
    if Locale.current.language.languageCode == .english,
      let own = await SpeechTranscriber.supportedLocale(equivalentTo: Locale.current)
    {
      return own
    }
    return await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: "en-US"))
  }

  /** Final results only: a set is logged from what was said, not from a guess that may still change. */
  nonisolated static func transcriber(_ locale: Locale) -> SpeechTranscriber {
    SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [], attributeOptions: [])
  }

  nonisolated static func install() async -> Bool {
    guard let locale = await locale() else { return false }
    do {
      if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber(locale)]) {
        try await request.downloadAndInstall()
      }
      return true
    } catch {
      return false
    }
  }

  func start() async throws {
    guard let locale = await Self.locale() else { throw VoiceLogError.unavailable }
    let transcriber = Self.transcriber(locale)
    if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
      try await request.downloadAndInstall()
    }
    guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
      throw VoiceLogError.unavailable
    }

    // Mixed with what's already playing, so music carries on; out of the speaker, or AirPods without
    // switching them to the call microphone, which would turn the music down to call quality.
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .allowBluetoothA2DP, .defaultToSpeaker])
    try session.setActive(true)

    let analyzer = SpeechAnalyzer(modules: [transcriber])
    let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream()
    self.analyzer = analyzer
    self.input = continuation
    self.format = format

    let onHeard = self.onHeard
    results = Task {
      do {
        for try await result in transcriber.results where result.isFinal {
          let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
          if !text.isEmpty { onHeard(text) }
        }
      } catch {}
    }

    try await analyzer.start(inputSequence: stream)
    try startEngine()
    observe()
  }

  func stop() async {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers = []
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    input?.finish()
    input = nil
    try? await analyzer?.finalizeAndFinishThroughEndOfInput()
    analyzer = nil
    results?.cancel()
    results = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  private func startEngine() throws {
    guard let format, let input else { return }
    let node = engine.inputNode
    let from = node.outputFormat(forBus: 0)
    guard let converter = AVAudioConverter(from: from, to: format) else { throw VoiceLogError.unavailable }
    node.removeTap(onBus: 0)
    node.installTap(onBus: 0, bufferSize: 4096, format: from) { buffer, _ in
      if let converted = Self.convert(buffer, with: converter, to: format) {
        input.yield(AnalyzerInput(buffer: converted))
      }
    }
    engine.prepare()
    try engine.start()
  }

  /** A call, or AirPods put in or taken out, stops the engine: it starts again with the new microphone. */
  private func observe() {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
        let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        guard raw == AVAudioSession.InterruptionType.ended.rawValue else { return }
        MainActor.assumeIsolated { self?.restartEngine() }
      })
    observers.append(
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.restartEngine() }
      })
  }

  private func restartEngine() {
    engine.stop()
    try? AVAudioSession.sharedInstance().setActive(true)
    try? startEngine()
  }

  nonisolated private static func convert(
    _ buffer: AVAudioPCMBuffer, with converter: AVAudioConverter, to format: AVAudioFormat
  ) -> AVAudioPCMBuffer? {
    if buffer.format == format { return buffer }
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * format.sampleRate / buffer.format.sampleRate) + 1
    guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return nil }
    var fed = false
    var error: NSError?
    converter.convert(to: out, error: &error) { _, status in
      if fed {
        status.pointee = .noDataNow
        return nil
      }
      fed = true
      status.pointee = .haveData
      return buffer
    }
    return error == nil && out.frameLength > 0 ? out : nil
  }
}

enum VoiceLogError: Error {
  case unavailable
}
