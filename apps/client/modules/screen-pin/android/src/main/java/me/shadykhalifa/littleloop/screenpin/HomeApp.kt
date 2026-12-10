package me.shadykhalifa.littleloop.screenpin

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.SystemClock
import android.util.Log

/**
 * LittleLoop as Android's Home app, for a parent who asks for it. `HomeActivity`
 * is switched off until then, so nobody else is ever offered the choice. What it
 * needs to know has to be readable with no JavaScript running, so it is kept
 * here and not with the app's other settings.
 */
internal object HomeApp {
  private const val TAG = "ScreenPin"
  private const val CHILD = "child"
  private const val LAUNCHER = "launcher"
  private const val CHOOSING = "choosing"
  private const val CHOOSING_MS = 5 * 60_000L

  private fun store(context: Context) =
    context.getSharedPreferences("littleloop.home", Context.MODE_PRIVATE)

  private fun activity(context: Context) = ComponentName(context, HomeActivity::class.java)

  private fun home() = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)

  /** The parent has asked for it. Android may still have another Home app. */
  fun isOn(context: Context) =
    context.packageManager.getComponentEnabledSetting(activity(context)) ==
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED

  fun set(context: Context, on: Boolean) {
    // While Android still says what the phone's own Home app is.
    if (on) rememberLauncher(context)
    context.packageManager.setComponentEnabledSetting(
      activity(context),
      if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED
      else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
  }

  fun isDefault(context: Context) = defaultHome(context) == context.packageName

  private fun defaultHome(context: Context) =
    context.packageManager
      .resolveActivity(home(), PackageManager.MATCH_DEFAULT_ONLY)
      ?.activityInfo?.packageName

  /**
   * The other Home apps, the phone's own first. Settings has a stand-in with a
   * negative priority for the time before the first unlock; it is not one.
   */
  private fun others(context: Context): List<String> =
    context.packageManager
      .queryIntentActivities(home(), PackageManager.MATCH_DEFAULT_ONLY)
      .filter { it.priority >= 0 && it.activityInfo.packageName != context.packageName }
      .sortedByDescending { it.activityInfo.applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM }
      .map { it.activityInfo.packageName }

  fun rememberLauncher(context: Context) {
    val current = defaultHome(context) ?: return
    // With none chosen, the answer is Android's chooser, which is not a Home app.
    if (current in others(context)) store(context).edit().putString(LAUNCHER, current).apply()
  }

  fun isChildMode(context: Context) = store(context).getBoolean(CHILD, false)

  fun setChildMode(context: Context, on: Boolean) =
    store(context).edit().putBoolean(CHILD, on).apply()

  /** The parent is off to Android's list of Home apps. */
  fun startChoosing(context: Context) =
    store(context).edit().putLong(CHOOSING, SystemClock.elapsedRealtime()).apply()

  /**
   * True once, for the first Home after that. Android opens a new Home app as
   * soon as it is picked, and the parent who picked this one belongs back in it.
   */
  fun takeChoosing(context: Context): Boolean {
    val since = store(context).getLong(CHOOSING, 0)
    if (since == 0L) return false
    store(context).edit().remove(CHOOSING).apply()
    return SystemClock.elapsedRealtime() - since in 0..CHOOSING_MS
  }

  /** Opens the Home app the phone had before. False if there is none to open. */
  fun openUsual(context: Context): Boolean {
    val others = others(context)
    val target = store(context).getString(LAUNCHER, null)?.takeIf { it in others }
      ?: others.firstOrNull()
      ?: return false
    return try {
      // A package and no component, so that Android still treats it as Home.
      context.startActivity(
        home()
          .setPackage(target)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION),
      )
      true
    } catch (error: RuntimeException) {
      Log.w(TAG, "Could not open the Home app $target", error)
      false
    }
  }
}
