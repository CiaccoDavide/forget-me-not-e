package com.davidecondense.forgetmenote

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    handleShareIntent(intent)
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
