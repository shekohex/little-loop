package me.shadykhalifa.littleloop.screenpin

import android.app.Activity
import android.os.Bundle
import android.util.Log

/**
 * Where Home lands when LittleLoop is the Home app. It shows nothing: during
 * child mode, and just after the parent picks it, it brings the app back, and
 * otherwise hands over to the phone's own Home app at once. Declared by
 * `plugins/with-home-screen.js`.
 */
class HomeActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val picked = HomeApp.takeChoosing(this)
    val stay = HomeApp.isChildMode(this) || picked
    Log.i("ScreenPin", if (stay) "Home: back to LittleLoop" else "Home: to the usual Home app")
    // With nowhere else to go, the app itself, or Android would ask for Home again and again.
    if (stay || !HomeApp.openUsual(this)) {
      packageManager.getLaunchIntentForPackage(packageName)?.let(::startActivity)
    }
    finish()
    @Suppress("DEPRECATION")
    overridePendingTransition(0, 0)
  }
}
