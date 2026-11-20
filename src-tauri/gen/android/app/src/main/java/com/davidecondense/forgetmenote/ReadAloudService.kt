package com.davidecondense.forgetmenote

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.IBinder

/**
 * Foreground `mediaPlayback` service while Read aloud plays (#185): keeps
 * the process (and the WebView's audio) alive with the screen off, and
 * shows a media notification / lock-screen control with play-pause + stop.
 */
class ReadAloudService : Service() {
  companion object {
    const val ACTION_START = "fmn.readaloud.START"
    const val ACTION_STATE = "fmn.readaloud.STATE"
    const val ACTION_PAUSE = "fmn.readaloud.PAUSE"
    const val ACTION_RESUME = "fmn.readaloud.RESUME"
    const val ACTION_STOP = "fmn.readaloud.STOP"
    const val EXTRA_LABELS = "labels"
    const val EXTRA_PLAYING = "playing"
    private const val CHANNEL = "fmn-read-aloud"
    private const val NOTIFICATION_ID = 4185
  }

  private var session: MediaSession? = null
  private var labels = ReadAloudLabels.parse("{}")
  private var playing = true

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_START -> {
        labels = ReadAloudLabels.parse(intent.getStringExtra(EXTRA_LABELS) ?: "{}")
        ensureSession()
        update(true)
      }
      ACTION_STATE -> update(intent.getBooleanExtra(EXTRA_PLAYING, true))
      ACTION_PAUSE -> ReadAloudMedia.command("pause")
      ACTION_RESUME -> ReadAloudMedia.command("resume")
      ACTION_STOP -> ReadAloudMedia.command("stop")
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    session?.isActive = false
    session?.release()
    session = null
    super.onDestroy()
  }

  private fun ensureSession() {
    if (session != null) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(NotificationManager::class.java)
      if (nm.getNotificationChannel(CHANNEL) == null) {
        val ch = NotificationChannel(CHANNEL, labels.title, NotificationManager.IMPORTANCE_LOW)
        ch.setShowBadge(false)
        nm.createNotificationChannel(ch)
      }
    }
    session = MediaSession(this, "ReadAloud").apply {
      setCallback(object : MediaSession.Callback() {
        override fun onPlay() = ReadAloudMedia.command("resume")
        override fun onPause() = ReadAloudMedia.command("pause")
        override fun onStop() = ReadAloudMedia.command("stop")
      })
      isActive = true
    }
  }

  private fun servicePending(action: String, code: Int): PendingIntent =
    PendingIntent.getService(
      this,
      code,
      Intent(this, ReadAloudService::class.java).setAction(action),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

  private fun update(nowPlaying: Boolean) {
    playing = nowPlaying
    val s = session ?: return
    s.setMetadata(
      MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_TITLE, labels.title)
        .putString(MediaMetadata.METADATA_KEY_ARTIST, labels.text)
        .build(),
    )
    s.setPlaybackState(
      PlaybackState.Builder()
        .setActions(
          PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or
            PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP,
        )
        .setState(
          if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
          PlaybackState.PLAYBACK_POSITION_UNKNOWN,
          1f,
        )
        .build(),
    )

    val toggle = if (playing) {
      Notification.Action.Builder(
        Icon.createWithResource(this, android.R.drawable.ic_media_pause),
        labels.pause,
        servicePending(ACTION_PAUSE, 1),
      ).build()
    } else {
      Notification.Action.Builder(
        Icon.createWithResource(this, android.R.drawable.ic_media_play),
        labels.resume,
        servicePending(ACTION_RESUME, 2),
      ).build()
    }
    val stop = Notification.Action.Builder(
      Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel),
      labels.stop,
      servicePending(ACTION_STOP, 3),
    ).build()
    val open = PendingIntent.getActivity(
      this,
      0,
      Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val notification = builder
      .setSmallIcon(R.drawable.ic_stat_read_aloud)
      .setContentTitle(labels.title)
      .setContentText(labels.text)
      .setContentIntent(open)
      .setDeleteIntent(servicePending(ACTION_STOP, 4))
      .setOngoing(playing)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .addAction(toggle)
      .addAction(stop)
      .setStyle(Notification.MediaStyle().setMediaSession(s.sessionToken).setShowActionsInCompactView(0, 1))
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }
}
