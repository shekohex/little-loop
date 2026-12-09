package me.shadykhalifa.littleloop.feedback

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Sends the feedback draft with screenshots to a mail app the grown-up picks.
 *
 * `send` builds one `ACTION_SEND` / `ACTION_SEND_MULTIPLE` intent: the address in
 * `EXTRA_EMAIL`, the subject, the body, and every image as a `FileProvider`
 * content URI in `EXTRA_STREAM` and in `ClipData`, with a read grant for whichever
 * app takes it. Only files in `cache/feedback/` are accepted; anything else is
 * refused, so this cannot be pointed at the app's own data.
 *
 * Files there are temporary: `sweep` removes the ones older than a given age, and
 * it runs whenever the app starts.
 */
class FeedbackMailModule : Module() {
  private fun context(): Context =
    appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)

  override fun definition() = ModuleDefinition {
    Name("FeedbackMail")

    OnCreate {
      appContext.reactContext?.let { sweep(it, MAX_AGE_MS) }
    }

    /** False when no installed app takes an email with attachments. */
    AsyncFunction("send") { to: String, subject: String, body: String, uris: List<String> ->
      val context = context()
      val root = File(context.cacheDir, DIRECTORY).canonicalFile
      val content = ArrayList<Uri>()
      for (given in uris) {
        val path = Uri.parse(given).path ?: throw CodedException("ERR_BAD_FILE", "Not a file", null)
        val file = File(path).canonicalFile
        if (!file.path.startsWith(root.path + File.separator) || !file.isFile) {
          throw CodedException("ERR_BAD_FILE", "Not a feedback file", null)
        }
        content.add(FileProvider.getUriForFile(context, "${context.packageName}.feedbackfiles", file))
      }
      if (content.isEmpty()) throw CodedException("ERR_NO_FILES", "Nothing to attach", null)

      val intent = Intent(if (content.size > 1) Intent.ACTION_SEND_MULTIPLE else Intent.ACTION_SEND).apply {
        type = "message/rfc822"
        putExtra(Intent.EXTRA_EMAIL, arrayOf(to))
        putExtra(Intent.EXTRA_SUBJECT, subject)
        putExtra(Intent.EXTRA_TEXT, body)
        if (content.size > 1) {
          putParcelableArrayListExtra(Intent.EXTRA_STREAM, content)
        } else {
          putExtra(Intent.EXTRA_STREAM, content[0])
        }
        clipData = ClipData.newRawUri("feedback", content[0]).also { clip ->
          for (i in 1 until content.size) clip.addItem(ClipData.Item(content[i]))
        }
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      if (context.packageManager.queryIntentActivities(intent, 0).isEmpty()) {
        return@AsyncFunction false
      }
      val chooser = Intent.createChooser(intent, null).apply {
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val activity = appContext.currentActivity
      if (activity != null) {
        activity.startActivity(chooser)
      } else {
        context.startActivity(chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    }

    /** Removes feedback files older than `maxAgeMs` (0: all of them). */
    Function("sweep") { maxAgeMs: Long ->
      sweep(context(), maxAgeMs)
    }
  }

  private fun sweep(context: Context, maxAgeMs: Long) {
    val now = System.currentTimeMillis()
    File(context.cacheDir, DIRECTORY).listFiles()?.forEach { file ->
      if (file.isFile && now - file.lastModified() >= maxAgeMs) file.delete()
    }
  }

  companion object {
    private const val DIRECTORY = "feedback"
    private const val MAX_AGE_MS = 60L * 60L * 1000L
  }
}
