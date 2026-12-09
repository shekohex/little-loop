package me.shadykhalifa.littleloop.lan

import android.util.Log

/**
 * Logging that exists in debug builds only. A release build writes nothing to
 * logcat from this module, because the messages name addresses, ports and
 * devices, which a family's phone has no reason to put in a log any other app
 * with log access could read.
 */
object Trace {
  fun i(tag: String, message: String) { if (BuildConfig.DEBUG) Log.i(tag, message) }
  fun d(tag: String, message: String) { if (BuildConfig.DEBUG) Log.d(tag, message) }
  fun w(tag: String, message: String) { if (BuildConfig.DEBUG) Log.w(tag, message) }
  fun w(tag: String, message: String, error: Throwable) { if (BuildConfig.DEBUG) Log.w(tag, message, error) }
  fun e(tag: String, message: String, error: Throwable) { if (BuildConfig.DEBUG) Log.e(tag, message, error) }
}
