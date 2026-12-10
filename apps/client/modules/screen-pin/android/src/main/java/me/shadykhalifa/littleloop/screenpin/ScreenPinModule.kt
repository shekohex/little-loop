package me.shadykhalifa.littleloop.screenpin

import android.app.Activity
import android.app.ActivityManager
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.util.Log
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android's app pinning ("lock task"). The app is not a device owner, so `pin`
 * only asks: the system shows its own confirmation, and the person can unpin
 * with the system's gesture at any time. No permission is involved.
 */
class ScreenPinModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ScreenPin")

    Function("isPinned") {
      val manager = appContext.reactContext?.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      manager != null && manager.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
    }

    /**
     * Whether unpinning with the system's gesture would stop at the screen lock.
     * `lock_to_app_exit_locked` is the system's "Ask for PIN before unpinning".
     * It is a hidden key: a version of Android may refuse to read it, and it is
     * absent until the pinning settings have been used. Both are "unknown".
     */
    Function("protection") {
      val context = appContext.reactContext
      val keyguard = context?.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
      val lockOnUnpin = try {
        when (context?.let { Settings.Secure.getString(it.contentResolver, LOCK_ON_UNPIN) }) {
          null -> "unknown"
          "0" -> "off"
          else -> "on"
        }
      } catch (error: SecurityException) {
        Log.w(TAG, "Not allowed to read $LOCK_ON_UNPIN", error)
        "unknown"
      }
      mapOf("screenLock" to (keyguard?.isDeviceSecure == true), "lockOnUnpin" to lockOnUnpin)
    }

    /** Resolves once the request is made, not once the person has answered it. */
    AsyncFunction("pin") {
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      try {
        activity.startLockTask()
        true
      } catch (error: RuntimeException) {
        // Not in the foreground just now; the next return to the app asks again.
        Log.w(TAG, "Could not ask to pin", error)
        false
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("unpin") {
      try {
        appContext.currentActivity?.stopLockTask()
      } catch (error: RuntimeException) {
        Log.w(TAG, "Could not unpin", error)
      }
    }.runOnQueue(Queues.MAIN)

    /**
     * There is no public action for the app pinning page. The first of these
     * has the "App pinning" row and scrolls to it; the others are the fallbacks.
     */
    AsyncFunction("openSettings") {
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      open(
        activity,
        Intent("com.android.settings.MORE_SECURITY_PRIVACY_SETTINGS")
          .putExtra(":settings:fragment_args_key", "screen_pinning_settings"),
        Intent(Settings.ACTION_SECURITY_SETTINGS),
        Intent(Settings.ACTION_SETTINGS),
      )
    }.runOnQueue(Queues.MAIN)

    /** Whether the parent has asked for the Home app, and whether Android has it. */
    Function("homeApp") {
      val context = appContext.reactContext
      if (context != null) HomeApp.rememberLauncher(context)
      mapOf(
        "on" to (context != null && HomeApp.isOn(context)),
        "isDefault" to (context != null && HomeApp.isDefault(context)),
      )
    }

    Function("setHomeApp") { on: Boolean ->
      appContext.reactContext?.let { HomeApp.set(it, on) }
    }

    Function("setChildAtHome") { child: Boolean ->
      appContext.reactContext?.let { HomeApp.setChildMode(it, child) }
    }

    /** Android's own page for choosing the Home app. */
    AsyncFunction("openHomeSettings") {
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      if (HomeApp.isOn(activity) && !HomeApp.isDefault(activity)) HomeApp.startChoosing(activity)
      open(activity, Intent(Settings.ACTION_HOME_SETTINGS), Intent(Settings.ACTION_SETTINGS))
    }.runOnQueue(Queues.MAIN)

    /** Hides the status and navigation bars; a swipe shows them for a moment. */
    AsyncFunction("setImmersive") { immersive: Boolean ->
      appContext.currentActivity?.window?.let { window ->
        val bars = WindowCompat.getInsetsController(window, window.decorView)
        if (immersive) {
          bars.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          bars.hide(WindowInsetsCompat.Type.systemBars())
        } else {
          bars.show(WindowInsetsCompat.Type.systemBars())
        }
      }
    }.runOnQueue(Queues.MAIN)
  }

  /** The first of these pages this phone has. */
  private fun open(activity: Activity, vararg pages: Intent) = pages.any { page ->
    try {
      activity.startActivity(page)
      true
    } catch (error: RuntimeException) {
      false
    }
  }

  private companion object {
    const val TAG = "ScreenPin"
    const val LOCK_ON_UNPIN = "lock_to_app_exit_locked"
  }
}
