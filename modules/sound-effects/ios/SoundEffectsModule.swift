import AVFoundation
import ExpoModulesCore

/// The app's short sounds: a set's tick and the beeps. Each plays from its start the moment it's
/// asked, every time. expo-audio's player rewinds only after it has been told to play, so a sound
/// that had played to its end once stayed silent the next time.
public class SoundEffectsModule: Module {
  private var players: [String: AVAudioPlayer] = [:]

  public func definition() -> ModuleDefinition {
    Name("SoundEffects")

    // The audio mode the app set as it started lets these play over music, and on silent.
    Function("load") { (name: String, uri: String) in
      guard let url = URL(string: uri), let player = try? AVAudioPlayer(contentsOf: url) else {
        return
      }
      player.prepareToPlay()
      self.players[name] = player
    }

    Function("play") { (name: String) in
      guard let player = self.players[name] else {
        return
      }
      player.currentTime = 0
      player.play()
    }
  }
}
