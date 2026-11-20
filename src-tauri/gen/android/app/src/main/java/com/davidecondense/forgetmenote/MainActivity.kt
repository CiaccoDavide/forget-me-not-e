package com.davidecondense.forgetmenote

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  /** Latest system-bar insets in CSS px, as JSON for the page (#189). */
  @Volatile private var insetsJson = "{\"top\":0,\"right\":0,\"bottom\":0,\"left\":0}"

  /** Read aloud audio focus / noisy receiver / media service (#185). */
  private val readAloud by lazy { ReadAloudController(this) }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    handleShareIntent(intent)
  }

  /**
   * The WebView reports env(safe-area-inset-*) as 0 although the app draws
   * edge-to-edge, so measure the real insets here and hand them to the page
   * (`src/app/androidBridge.ts`), plus let it pick bar icon colours (#189).
   */
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(SystemBarsBridge(), "FmnAndroid")
    ReadAloudMedia.sink = { cmd ->
      runOnUiThread {
        webView.evaluateJavascript("window.__fmnMedia && window.__fmnMedia('$cmd')", null)
      }
    }
    ViewCompat.setOnApplyWindowInsetsListener(webView) { _, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      val d = resources.displayMetrics.density
      val json = "{\"top\":${bars.top / d},\"right\":${bars.right / d}," +
        "\"bottom\":${bars.bottom / d},\"left\":${bars.left / d}}"
      if (json != insetsJson) {
        insetsJson = json
        webView.evaluateJavascript("window.__fmnInsets && window.__fmnInsets($json)", null)
      }
      insets // don't consume: the WebView still handles the keyboard
    }
    ViewCompat.requestApplyInsets(webView)
  }

  private inner class SystemBarsBridge {
    @JavascriptInterface
    fun getInsets(): String = insetsJson

    @JavascriptInterface
    fun setDarkSystemBars(dark: Boolean) {
      runOnUiThread {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
      }
    }

    /** Mobile data / metered hotspot: model downloads ask first (#186). */
    @JavascriptInterface
    fun isMeteredNetwork(): Boolean {
      val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      return cm.isActiveNetworkMetered
    }

    /**
     * Battery level, charging and thermal status for Assist's guardrails
     * (#187): {"level":0-100,"charging":bool,"thermal":0-6}.
     */
    @JavascriptInterface
    fun powerState(): String {
      val battery = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
      val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
      val percent = if (level >= 0 && scale > 0) level * 100 / scale else -1
      // On power = plugged in (a full or paused battery on a charger isn't draining).
      val charging = (battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0
      val thermal = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        (getSystemService(Context.POWER_SERVICE) as PowerManager).currentThermalStatus
      } else {
        0
      }
      return "{\"level\":$percent,\"charging\":$charging,\"thermal\":$thermal}"
    }

    @JavascriptInterface
    fun mediaStart(labelsJson: String) {
      runOnUiThread { readAloud.start(labelsJson) }
    }

    @JavascriptInterface
    fun mediaState(playing: Boolean) {
      runOnUiThread { readAloud.setPlaying(playing) }
    }

    @JavascriptInterface
    fun mediaStop() {
      runOnUiThread { readAloud.stop() }
    }
  }

  override fun onDestroy() {
    readAloud.stop()
    ReadAloudMedia.sink = null
    super.onDestroy()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handleShareIntent(intent)
  }

  /**
   * ACTION_SEND / SEND_MULTIPLE → forgetmenote://capture|clip deep link (#144).
   * Reuses the existing deep-link → capture-queue path.
   */
  private fun handleShareIntent(intent: Intent?) {
    if (intent == null) return
    val action = intent.action ?: return
    if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return

    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty()
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
    val type = intent.type ?: ""

    val deepLink: Uri? = when {
      text.isNotEmpty() && looksLikeHttpUrl(text) -> {
        Uri.Builder()
          .scheme("forgetmenote")
          .authority("clip")
          .appendQueryParameter("url", text)
          .apply {
            if (subject.isNotEmpty()) appendQueryParameter("title", subject)
          }
          .build()
      }
      text.isNotEmpty() -> {
        Uri.Builder()
          .scheme("forgetmenote")
          .authority("capture")
          .appendQueryParameter("text", text)
          .apply {
            if (subject.isNotEmpty()) appendQueryParameter("title", subject)
          }
          .build()
      }
      type.startsWith("image/") || type.startsWith("audio/") || type == "*/*" -> {
        val uris = mutableListOf<Uri>()
        @Suppress("DEPRECATION")
        if (action == Intent.ACTION_SEND) {
          intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.add(it) }
        } else {
          intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        }
        if (uris.isEmpty()) null
        else {
          val body = uris.joinToString("\n") { it.toString() }
          Uri.Builder()
            .scheme("forgetmenote")
            .authority("capture")
            .appendQueryParameter("text", body)
            .appendQueryParameter("title", subject.ifEmpty { "Shared media" })
            .build()
        }
      }
      else -> null
    } ?: return

    // Route through the deep-link intent filter so Rust/TS enqueue as usual.
    val view = Intent(Intent.ACTION_VIEW, deepLink)
    view.setPackage(packageName)
    view.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
    startActivity(view)
  }

  private fun looksLikeHttpUrl(value: String): Boolean {
    val t = value.trim()
    return (t.startsWith("http://") || t.startsWith("https://")) && !t.contains(Regex("\\s"))
  }
}
