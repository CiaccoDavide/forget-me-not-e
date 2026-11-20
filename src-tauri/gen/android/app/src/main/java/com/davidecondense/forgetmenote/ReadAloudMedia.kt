package com.davidecondense.forgetmenote

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import org.json.JSONObject

/**
 * Read aloud as a media app (#185). Commands from the notification, media
 * keys, audio-focus loss and "headphones unplugged" go to the page as
 * window.__fmnMedia("pause" | "resume" | "stop") through [sink].
 */
object ReadAloudMedia {
  @Volatile var sink: ((String) -> Unit)? = null

  fun command(cmd: String) {
    sink?.invoke(cmd)
  }
}

/** Notification labels from the page (already translated). */
data class ReadAloudLabels(
  val title: String,
  val text: String,
  val pause: String,
  val resume: String,
  val stop: String,
) {
  companion object {
    fun parse(json: String): ReadAloudLabels {
      val o = runCatching { JSONObject(json) }.getOrElse { JSONObject() }
      return ReadAloudLabels(
        o.optString("title", "Read aloud"),
        o.optString("text", ""),
        o.optString("pause", "Pause"),
        o.optString("resume", "Resume"),
        o.optString("stop", "Stop"),
      )
    }
  }
}

/**
 * Audio focus + becoming-noisy receiver + the foreground service. Focus
 * loss pauses and never auto-resumes: the user resumes (#185).
 */
class ReadAloudController(private val activity: Activity) {
  private val audio = activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private var focusRequest: AudioFocusRequest? = null
  private var noisyRegistered = false
  private var active = false

  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    when (change) {
      AudioManager.AUDIOFOCUS_LOSS,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT,
      // Speech shouldn't duck under another app: pause instead.
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> ReadAloudMedia.command("pause")
    }
  }

  private val noisyReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
        ReadAloudMedia.command("pause")
      }
    }
  }

  fun start(labelsJson: String) {
    active = true
    requestFocus()
    if (!noisyRegistered) {
      val filter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        activity.registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
      } else {
        activity.registerReceiver(noisyReceiver, filter)
      }
      noisyRegistered = true
    }
    val intent = Intent(activity, ReadAloudService::class.java)
      .setAction(ReadAloudService.ACTION_START)
      .putExtra(ReadAloudService.EXTRA_LABELS, labelsJson)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      activity.startForegroundService(intent)
    } else {
      activity.startService(intent)
    }
  }

  fun setPlaying(playing: Boolean) {
    if (!active) return
    if (playing) requestFocus()
    activity.startService(
      Intent(activity, ReadAloudService::class.java)
        .setAction(ReadAloudService.ACTION_STATE)
        .putExtra(ReadAloudService.EXTRA_PLAYING, playing),
    )
  }

  fun stop() {
    if (!active) return
    active = false
    abandonFocus()
    if (noisyRegistered) {
      runCatching { activity.unregisterReceiver(noisyReceiver) }
      noisyRegistered = false
    }
    activity.stopService(Intent(activity, ReadAloudService::class.java))
  }

  private fun requestFocus() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val req = focusRequest ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build(),
        )
        .setWillPauseWhenDucked(true)
        .setOnAudioFocusChangeListener(focusListener)
        .build()
        .also { focusRequest = it }
      audio.requestAudioFocus(req)
    } else {
      @Suppress("DEPRECATION")
      audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
    }
  }

  private fun abandonFocus() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      focusRequest?.let { audio.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION")
      audio.abandonAudioFocus(focusListener)
    }
  }
}
