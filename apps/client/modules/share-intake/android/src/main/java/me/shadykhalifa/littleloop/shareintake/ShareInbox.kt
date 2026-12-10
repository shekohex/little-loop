package me.shadykhalifa.littleloop.shareintake

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Process
import android.provider.OpenableColumns
import android.util.Log
import java.io.File
import java.util.UUID

private const val TAG = "ShareInbox"
private const val MAX_ITEMS = 100
/** Left free on the device whatever is shared. */
private const val RESERVE_BYTES = 256L * 1024 * 1024
/** How often the free space is looked at again while copying. */
private const val SPACE_STEP = 16L * 1024 * 1024

/**
 * Videos another app shared, from the activity that received them until a grown-up
 * has entered the PIN. Only the activity's own `SEND` intents put anything here:
 * no address the app is opened with can name a file. Nothing is read until `copy`.
 */
object ShareInbox {
  private var waiting: List<Uri> = emptyList()

  /** Goes up with every share and every clearing, so a copy of an older one stops. */
  @Volatile private var generation = 0

  /** Replaces whatever was waiting. The number tells one share from the next. */
  @Synchronized
  fun offer(shared: List<Uri>): Int {
    generation += 1
    waiting = shared.take(MAX_ITEMS)
    return generation
  }

  @Synchronized
  fun clear() {
    generation += 1
    waiting = emptyList()
  }

  @Synchronized
  fun count() = waiting.size

  @Synchronized
  private fun claim(): Pair<Int, List<Uri>> {
    val claimed = generation to waiting
    waiting = emptyList()
    return claimed
  }

  private fun folder(context: Context) = File(context.cacheDir, "shared")

  /** Copies from an earlier run of the app, which nothing remembers. */
  fun sweep(context: Context) {
    folder(context).listFiles()?.forEach { it.delete() }
  }

  /**
   * Only what Android granted this app to read, from another app, and a video. An
   * address of one of our own providers would hand our private files to whoever asked.
   */
  private fun allowed(context: Context, uri: Uri): Boolean {
    if (uri.scheme != ContentResolver.SCHEME_CONTENT) return false
    val authority = uri.authority?.substringAfterLast('@') ?: return false
    val owner = context.packageManager.resolveContentProvider(authority, 0)?.packageName
    if (owner == context.packageName) return false
    val granted = context.checkUriPermission(
      uri,
      Process.myPid(),
      Process.myUid(),
      Intent.FLAG_GRANT_READ_URI_PERMISSION,
    )
    if (granted != PackageManager.PERMISSION_GRANTED) return false
    val type = context.contentResolver.getType(uri)
    return type == null || type.startsWith("video/") || type == "application/octet-stream"
  }

  private fun describe(context: Context, uri: Uri): Pair<String, Long> {
    var name: String? = null
    var size = -1L
    context.contentResolver
      .query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
      ?.use {
        if (!it.moveToFirst()) return@use
        name = it.getString(0)
        if (!it.isNull(1)) size = it.getLong(1)
      }
    return (name?.trim()?.take(255)?.ifEmpty { null } ?: "video.mp4") to size
  }

  private class Stopped(val problem: String) : Exception()

  private fun transfer(context: Context, uri: Uri, target: File, maxBytes: Long, mine: Int) {
    val input = context.contentResolver.openInputStream(uri) ?: throw Stopped("unreadable")
    input.use { source ->
      target.outputStream().use { sink ->
        val buffer = ByteArray(256 * 1024)
        var written = 0L
        var checked = 0L
        while (true) {
          if (generation != mine) throw Stopped("superseded")
          val read = source.read(buffer)
          if (read < 0) break
          written += read
          if (written > maxBytes) throw Stopped("too-large")
          if (written - checked >= SPACE_STEP) {
            checked = written
            if (target.parentFile!!.usableSpace < RESERVE_BYTES) throw Stopped("storage")
          }
          sink.write(buffer, 0, read)
        }
      }
    }
  }

  /**
   * Copies what is waiting into the app's cache, one at a time. Each entry has a
   * `uri`, or the `problem` that left it out. Empty if a newer share took over.
   */
  fun copy(context: Context, maxBytes: Long): List<Map<String, Any?>> {
    val (mine, streams) = claim()
    val folder = folder(context).apply { mkdirs() }
    val copied = mutableListOf<File>()
    val result = mutableListOf<Map<String, Any?>>()
    fun entry(name: String, size: Long, uri: String?, problem: String?) {
      result.add(mapOf("name" to name, "size" to size.toDouble(), "uri" to uri, "problem" to problem))
    }

    for (stream in streams) {
      if (generation != mine) break
      var name = "video.mp4"
      var size = -1L
      var target: File? = null
      try {
        if (!allowed(context, stream)) throw Stopped("unreadable")
        val described = describe(context, stream)
        name = described.first
        size = described.second
        if (size > maxBytes) throw Stopped("too-large")
        if (folder.usableSpace - RESERVE_BYTES < maxOf(size, 0)) throw Stopped("storage")
        val extension = name.substringAfterLast('.', "").lowercase().filter { it.isLetterOrDigit() }
        target = File(folder, "${UUID.randomUUID()}.${extension.take(5).ifEmpty { "mp4" }}")
        transfer(context, stream, target, maxBytes, mine)
        copied.add(target)
        entry(name, target.length(), Uri.fromFile(target).toString(), null)
      } catch (error: Exception) {
        target?.delete()
        val problem = (error as? Stopped)?.problem ?: "unreadable"
        Log.w(TAG, "Left a shared video out: $problem", error.takeIf { it !is Stopped })
        // A file that turned out too long still has to say so, with a size over the limit.
        entry(name, if (problem == "too-large") maxOf(size, maxBytes + 1) else size, null, problem)
      }
    }

    if (generation != mine) {
      copied.forEach { it.delete() }
      return emptyList()
    }
    return result
  }
}
