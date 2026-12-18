package expo.modules.soundeffects

import android.media.AudioAttributes
import android.media.SoundPool
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The app's short sounds, through Android's player for sound effects. A media player would take over the headset's
 * play and pause buttons each time it played, from the music playing alongside; Android leaves this one out of that.
 */
class SoundEffectsModule : Module() {
  private var pool: SoundPool? = null
  private val sounds = mutableMapOf<String, Int>()

  override fun definition() = ModuleDefinition {
    Name("SoundEffects")

    OnCreate {
      pool = SoundPool.Builder()
        .setMaxStreams(4)
        .setAudioAttributes(
          AudioAttributes.Builder()
            // At media volume, like the app's other sounds, and never asking other audio to stop.
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        )
        .build()
    }

    /** Readies the sound in a file, to play by its name. */
    Function("load") { name: String, uri: String ->
      val path = Uri.parse(uri).path
      val pool = pool
      if (path != null && pool != null) sounds[name] = pool.load(path, 1)
    }

    Function("play") { name: String ->
      val id = sounds[name]
      if (id != null) pool?.play(id, 1f, 1f, 1, 0, 1f)
    }

    OnDestroy {
      pool?.release()
      pool = null
    }
  }
}
