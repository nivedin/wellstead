package expo.modules.homewidgets

import org.json.JSONArray
import org.json.JSONObject

/**
 * A workout under way, as the app tells it to the card on the lock screen: `CardPlan` in `src/lib/workout-card.ts`. What
 * the card does with it is the iPhone's too, `Card.swift` in `targets/widgets/Core`: a change to one is made to the other.
 */
internal class CardPlan(private val json: JSONObject) {
  val workout: String = json.getString("workout")
  val name: String = json.getString("name")
  val startedAt: Long = json.getLong("startedAt")

  /** Sets done, and all there are. */
  val done: Int = json.getInt("done")
  val of: Int = json.getInt("of")

  /** The sets still to do, in the order they come, and after them what the card says once they're done. Never empty. */
  val sets: List<CardSet> = json.getJSONArray("sets").objects().map(::CardSet)
  val rest: CardRest? = json.optJSONObject("rest")?.let { CardRest(it.getLong("from"), it.getLong("to"), it.getBoolean("quiet")) }

  /** No rest's end is told, one that's begun here neither. */
  val quiet: Boolean = json.optBoolean("quiet")

  /** When the first of the sets, a timed one, began. */
  val heldFrom: Long? = if (json.isNull("heldFrom")) null else json.getLong("heldFrom")

  /** The accent's shades, as "#RRGGBB". */
  val accent: String = json.getJSONObject("look").getString("accent")
  val hot: String = json.getJSONObject("look").getString("hot")

  override fun toString(): String = json.toString()
  override fun equals(other: Any?): Boolean = other is CardPlan && other.toString() == toString()
  override fun hashCode(): Int = toString().hashCode()

  /** Where the card starts. */
  fun opening(now: Long): CardState = when {
    heldFrom != null -> CardState(CardState.Phase.held, 0, heldFrom, heldFrom + sets[0].hold * 1000L)
    rest != null && rest.to > now -> CardState(CardState.Phase.rest, 0, rest.from, rest.to, rest.quiet)
    else -> CardState()
  }

  /**
   * What a tap comes to: where the card goes, and what the app is to write down. Null when it was meant for what the card
   * has since moved on from, as the second of two quick taps is.
   */
  fun tapped(kind: CardTap.Kind, set: String, state: CardState, now: Long, id: String): Pair<CardState, CardTap>? {
    val up = sets.getOrNull(state.at)?.takeIf { it.id == set } ?: return null
    val tap = CardTap(id, workout, set, kind, now)

    // Once a rest is over the card shows its set with no word from the app, so it can be logged or begun from there too.
    val ready = state.phase == CardState.Phase.set || state.phase == CardState.Phase.rest && now >= state.to

    return when (kind) {
      CardTap.Kind.log -> if (ready && up.does == CardSet.Does.log) after(state, now, tap) else null

      CardTap.Kind.hold -> {
        if (!ready || up.does != CardSet.Does.hold) return null
        val next = CardState(CardState.Phase.held, state.at, now, now + up.hold * 1000L)
        next to if (next.to > now) tap.copy(to = next.to) else tap
      }

      CardTap.Kind.stop -> {
        val seconds = ((now - state.from) / 1000).toInt()
        // Under a second is a slip, and it goes on counting.
        if (state.phase != CardState.Phase.held || seconds < 1) null else after(state, now, tap.copy(seconds = seconds))
      }

      CardTap.Kind.more -> {
        // A moment late is still meant.
        if (state.phase != CardState.Phase.rest || now >= state.to + 1500) return null
        val next = state.copy(to = maxOf(state.to, now) + REST_STEP, quiet = false)
        next to tap.copy(to = next.to)
      }

      CardTap.Kind.skip -> if (state.phase == CardState.Phase.rest) CardState(at = state.at) to tap else null
    }
  }

  /** The set done: its rest, or straight on to the next. */
  private fun after(state: CardState, now: Long, tap: CardTap): Pair<CardState, CardTap> {
    val rest = sets[state.at].rest * 1000L
    if (rest <= 0 || state.at + 1 >= sets.size) return CardState(at = minOf(state.at + 1, sets.lastIndex)) to tap
    return CardState(CardState.Phase.rest, state.at + 1, now, now + rest) to tap.copy(to = now + rest)
  }

  /** What the phone says once a time is up, with the app shut or behind another. */
  fun alert(state: CardState, now: Long): CardAlert? {
    val set = sets.getOrNull(state.at) ?: return null
    if (state.to <= now || state.quiet) return null
    return when (state.phase) {
      CardState.Phase.set -> null
      CardState.Phase.rest -> if (quiet) null else CardAlert("rest-over", "Rest over", listOf(set.lift, set.load).filter { it.isNotEmpty() }.joinToString(" · "), state.to)
      CardState.Phase.held -> CardAlert("stopwatch-reached", set.lift, set.load, state.to)
    }
  }

  companion object {
    /** How much longer "+15" makes a rest. */
    const val REST_STEP = 15_000L
  }
}

internal class CardSet(json: JSONObject) {
  /** What its button does: log it there and then, start its count, or open the app. */
  enum class Does { log, hold, open }

  val id: String = json.getString("id")
  val lift: String = json.getString("lift")

  /** "80 kg × 5", and as there's room for beside the phone's clock: "80 × 5". */
  val load: String = json.getString("load")
  val brief: String = json.getString("brief")

  /** "Set 3 of 4", and on its button "Log Set 3 of 4". */
  val place: String = json.getString("place")
  val action: String = json.getString("action")

  /** How many of its lift's sets are before it, and how many there are. */
  val before: Int = json.optInt("before")
  val among: Int = json.optInt("among")
  val does: Does = Does.valueOf(json.getString("does"))

  /** The seconds a timed one is held for, and those of rest after it. */
  val hold: Int = json.getInt("hold")
  val rest: Int = json.getInt("rest")

  /** The first of an exercise after another's. */
  val fresh: Boolean = json.getBoolean("fresh")

  /** The body, what the lift trains lit. */
  val picture: Drawn = Drawn(json.getJSONObject("picture"))
}

/** A picture the app drew: its file, empty until there is one, and how far down it to start, as a share of its height. */
internal data class Drawn(val name: String, val from: Double = 0.0) {
  constructor(json: JSONObject) : this(json.getString("name"), json.getDouble("from"))
}

/** `quiet`: its end isn't told by the phone, as when the watch is timing it. */
internal data class CardRest(val from: Long, val to: Long, val quiet: Boolean)

/** Where the card is in its plan. */
internal data class CardState(
  val phase: Phase = Phase.set,
  /** The set to do, being held, or coming after the rest: its place in the plan's sets. */
  val at: Int = 0,
  /** The rest's start and end, or a timed set's and when its time is reached. */
  val from: Long = 0,
  val to: Long = 0,
  val quiet: Boolean = false,
) {
  enum class Phase { set, held, rest }

  /** Whether its time is up, which the phone has told of. */
  fun over(now: Long): Boolean = phase != Phase.set && to <= now

  fun toJson(): JSONObject = JSONObject().put("phase", phase.name).put("at", at).put("from", from).put("to", to).put("quiet", quiet)

  companion object {
    fun from(json: JSONObject) = CardState(Phase.valueOf(json.getString("phase")), json.getInt("at"), json.getLong("from"), json.getLong("to"), json.getBoolean("quiet"))
  }
}

/** What was tapped, for the app to write down when it next runs: `CardTap` there. */
internal data class CardTap(
  val id: String,
  val workout: String,
  /** The set it was tapped for: the one done, or the one a rest comes before. */
  val set: String,
  val kind: Kind,
  val at: Long,
  /** What a timed set was held for. */
  val seconds: Int? = null,
  /** When the rest it began or moved ends, or a timed set's time is reached. */
  val to: Long? = null,
) {
  enum class Kind { log, hold, stop, more, skip }

  fun toJson(): JSONObject =
    JSONObject().put("id", id).put("workout", workout).put("set", set).put("kind", kind.name).put("at", at).putOpt("seconds", seconds).putOpt("to", to)

  companion object {
    fun from(json: JSONObject) = CardTap(
      json.getString("id"), json.getString("workout"), json.getString("set"), Kind.valueOf(json.getString("kind")), json.getLong("at"),
      if (json.has("seconds")) json.getInt("seconds") else null, if (json.has("to")) json.getLong("to") else null,
    )
  }
}

internal data class CardAlert(val id: String, val title: String, val body: String, val at: Long)

/** All the card knows, kept as one text: it's read again when a tap starts the app anew. */
internal data class CardMemory(
  val plan: CardPlan,
  val state: CardState,
  /** Tapped, and not yet written down by the app. */
  val taps: List<CardTap> = emptyList(),
  /** Swiped away: it stays away for this workout. */
  val dismissed: Boolean = false,
) {
  /**
   * What the app says now, taken in, unless something's been tapped that it hasn't heard of: that would put the card back.
   * `written` are the taps it has written down, and `seen` is whether the app is in front. The plan it had stands then,
   * with the taps left.
   */
  fun take(plan: CardPlan, written: List<String>, seen: Boolean, now: Long): CardMemory {
    val left = taps.filter { it.id !in written }
    if (left.any { it.workout == plan.workout }) return copy(taps = left)
    val opening = plan.opening(now)
    // The app may end a rest itself as it runs out. Until that's seen, or the workout goes on, the card says it's over.
    val told = !seen && opening.phase == CardState.Phase.set && state.phase == CardState.Phase.rest && state.over(now) &&
      plan.sets[0].id == this.plan.sets[state.at].id
    return CardMemory(plan, if (told) state.copy(at = 0) else opening, dismissed = dismissed && plan.workout == this.plan.workout)
  }

  /** Null for a tap that's meant for what the card has moved on from. */
  fun tap(kind: CardTap.Kind, set: String, now: Long, id: String): CardMemory? {
    val (next, tap) = plan.tapped(kind, set, state, now, id) ?: return null
    return copy(state = next, taps = taps + tap)
  }

  override fun toString(): String =
    JSONObject().put("plan", JSONObject(plan.toString())).put("state", state.toJson()).put("taps", JSONArray(taps.map(CardTap::toJson))).put("dismissed", dismissed).toString()

  companion object {
    fun from(text: String): CardMemory {
      val json = JSONObject(text)
      return CardMemory(
        CardPlan(json.getJSONObject("plan")), CardState.from(json.getJSONObject("state")),
        json.getJSONArray("taps").objects().map(CardTap::from), json.getBoolean("dismissed"),
      )
    }
  }
}

internal fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }
