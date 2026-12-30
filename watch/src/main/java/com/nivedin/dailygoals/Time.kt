package com.nivedin.dailygoals

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlin.math.ceil
import kotlinx.coroutines.delay

/**
 * The time, on each whole second counted from `from` up to `until`, so a countdown lands on zero
 * exactly. It only runs while the screen is on. Read it where the second is shown and nowhere above,
 * so that's all that's drawn again.
 */
@Composable
fun rememberTime(from: Long, until: Long = Long.MAX_VALUE): State<Long> {
  // Looked at again for another countdown, which would start from when the last one ended.
  val time = remember(from, until) { mutableLongStateOf(System.currentTimeMillis()) }
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  LaunchedEffect(from, until) {
    lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
      while (true) {
        val now = System.currentTimeMillis()
        time.longValue = now
        if (now >= until) break
        delay(1000 - (now - from).mod(1000L))
      }
    }
  }
  return time
}

fun secondsLeft(endsAt: Long, now: Long) = ceil((endsAt - now).coerceAtLeast(0) / 1000.0).toLong()
