import AVFoundation
import ExpoModulesCore
import Speech
import os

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
    Events("onHeard", "onStopped", "onLevel")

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
      let listener = await VoiceListener(
        onHeard: { [weak self] text, final in self?.sendEvent("onHeard", ["text": text, "final": final]) },
        onStopped: { [weak self] in self?.sendEvent("onStopped") },
        onLevel: { [weak self] level, at in self?.sendEvent("onLevel", ["level": level, "at": at]) })
      self.listener = listener
      do {
        try await listener.start()
      } catch {
        self.listener = nil
        await listener.stop()
        throw error
      }
    }

    // Says what a command did, for when the workout isn't on screen: not heard by itself.
    AsyncFunction("speak") { (text: String) async in
      guard #available(iOS 26.0, *), let listener = self.listener as? VoiceListener else { return }
      await listener.speak(text)
    }

    // Finalises what's been heard so far, at once: the app's own sense that speech has ended is quicker than the
    // transcriber's.
    AsyncFunction("finalize") { () async in
      guard #available(iOS 26.0, *), let listener = self.listener as? VoiceListener else { return }
      await listener.finalize()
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
  private let onHeard: @Sendable (String, Bool) -> Void
  /** The microphone was lost and couldn't be got back: after a call, Siri or an alarm, in the background. */
  private let onStopped: @Sendable () -> Void
  /** The microphone's loudness in dB, and when, in ms since 1970, for the app to tell when speech ends. */
  private let onLevel: @Sendable (Float, Double) -> Void
  private let engine = AVAudioEngine()
  private var analyzer: SpeechAnalyzer?
  private var input: AsyncStream<AnalyzerInput>.Continuation?
  private var results: Task<Void, Never>?
  private var format: AVAudioFormat?
  private var observers: [NSObjectProtocol] = []
  private let speaker = Speaker()
  /** Shut while the phone speaks, so it doesn't hear itself: "Rest 2 minutes" would start the rest again. */
  private let deaf = Gate()

  init(
    onHeard: @escaping @Sendable (String, Bool) -> Void, onStopped: @escaping @Sendable () -> Void,
    onLevel: @escaping @Sendable (Float, Double) -> Void
  ) {
    self.onHeard = onHeard
    self.onStopped = onStopped
    self.onLevel = onLevel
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

  /**
   * Early guesses as well as final results, as soon as it has them: the app acts on a guess that holds still, for
   * speed, and the final one corrects it.
   */
  nonisolated static func transcriber(_ locale: Locale) -> SpeechTranscriber {
    SpeechTranscriber(
      locale: locale, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: [])
  }

  /** What's said to it, so it hears "Skip" rather than "Ship", and "RPE" at all. */
  nonisolated static let commands = [
    "Log", "Just log", "Add a set", "Change to", "RPE", "Remove set", "Next exercise", "Skip", "Skip rest", "Rest",
    "Undo", "Finish workout", "kg", "kilos", "pounds", "reps", "for",
  ]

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
    // iOS keeps haptics off while an app records, and this records the whole workout: every tap would go unfelt.
    try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
    try session.setActive(true)

    let analyzer = SpeechAnalyzer(
      modules: [transcriber], options: .init(priority: .userInitiated, modelRetention: .processLifetime))
    let context = AnalysisContext()
    context.contextualStrings[.general] = Self.commands
    try await analyzer.setContext(context)
    try await analyzer.prepareToAnalyze(in: format)
    let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream()
    self.analyzer = analyzer
    self.input = continuation
    self.format = format

    let onHeard = self.onHeard
    results = Task {
      do {
        for try await result in transcriber.results {
          let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
          if !text.isEmpty { onHeard(text, result.isFinal) }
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
    let deaf = self.deaf
    let onLevel = self.onLevel
    // Small buffers, about 20 ms: the less audio waits here, the sooner it's heard.
    node.installTap(onBus: 0, bufferSize: 1024, format: from) { buffer, _ in
      if deaf.shut { return }
      onLevel(Self.loudness(buffer), Date().timeIntervalSince1970 * 1000)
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
    guard input != nil else { return }
    engine.stop()
    do {
      try AVAudioSession.sharedInstance().setActive(true)
      try startEngine()
    } catch {
      onStopped()
    }
  }

  func finalize() async {
    try? await analyzer?.finalize(through: nil)
  }

  /** A buffer's loudness, in dB below full scale. */
  nonisolated private static func loudness(_ buffer: AVAudioPCMBuffer) -> Float {
    guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return -100 }
    var sum: Float = 0
    for i in 0..<Int(buffer.frameLength) { sum += samples[i] * samples[i] }
    return 10 * log10(sum / Float(buffer.frameLength) + 1e-10)
  }

  func speak(_ text: String) async {
    deaf.set(true)
    await speaker.say(text)
    // The room's echo of it.
    try? await Task.sleep(for: .milliseconds(300))
    deaf.set(false)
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

/** Shuts the microphone's tap while the phone speaks, read on the audio thread: iOS 17 has no `Atomic`. */
final class Gate: Sendable {
  private let lock = OSAllocatedUnfairLock(initialState: false)
  var shut: Bool { lock.withLock { $0 } }
  func set(_ value: Bool) { lock.withLock { $0 = value } }
}

/**
 * Speech in the system's own audio session rather than the app's, which mixes with music and can't lower it
 * without stopping the microphone.
 */
@MainActor
final class Speaker: NSObject, AVSpeechSynthesizerDelegate {
  private let synthesizer = AVSpeechSynthesizer()
  private var finished: CheckedContinuation<Void, Never>?

  override init() {
    super.init()
    synthesizer.usesApplicationAudioSession = false
    synthesizer.delegate = self
  }

  func say(_ text: String) async {
    finished?.resume()
    finished = nil
    synthesizer.stopSpeaking(at: .immediate)
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = AVSpeechSynthesisVoice(language: Locale.current.language.languageCode == .english ? Locale.current.identifier : "en-US")
    await withCheckedContinuation { continuation in
      finished = continuation
      synthesizer.speak(utterance)
    }
  }

  nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    Task { @MainActor in self.done() }
  }

  nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
    Task { @MainActor in self.done() }
  }

  private func done() {
    finished?.resume()
    finished = nil
  }
}

enum VoiceLogError: Error {
  case unavailable
}
