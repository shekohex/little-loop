package me.shadykhalifa.littleloop.updates

import android.app.Activity
import android.util.Log
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Google Play's in-app updates. It only reports and does what it is told: when to
 * ask is decided in `src/update`. An app that Play did not install gets no
 * answer from Play, which comes out here as `null` or `false`.
 */
class AppUpdatesModule : Module() {
  private var manager: AppUpdateManager? = null

  private val listener = InstallStateUpdatedListener { state ->
    if (state.installStatus() == InstallStatus.DOWNLOADED) sendEvent(DOWNLOADED)
  }

  private fun updates(): AppUpdateManager? =
    manager ?: appContext.reactContext?.let { AppUpdateManagerFactory.create(it) }?.also {
      it.registerListener(listener)
      manager = it
    }

  override fun definition() = ModuleDefinition {
    Name("AppUpdates")

    Events(DOWNLOADED)

    AsyncFunction("status") { promise: Promise ->
      val updates = updates() ?: return@AsyncFunction promise.resolve(null)
      updates.appUpdateInfo
        .addOnSuccessListener { info ->
          promise.resolve(
            mapOf(
              "available" to (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE),
              "inProgress" to
                (info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS),
              "downloaded" to (info.installStatus() == InstallStatus.DOWNLOADED),
              "priority" to info.updatePriority(),
              "flexibleAllowed" to info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE),
              "immediateAllowed" to info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE),
            ),
          )
        }
        .addOnFailureListener { error ->
          // Not from Play, or Play is not there: nothing to offer.
          Log.i(TAG, "Play has no answer about updates: ${error.message}")
          promise.resolve(null)
        }
    }

    /** Shows Play's own screen. True once the person has agreed to it. */
    AsyncFunction("start") { immediate: Boolean, promise: Promise ->
      val updates = updates()
      val activity = appContext.currentActivity
      if (updates == null || activity == null) return@AsyncFunction promise.resolve(false)
      val type = if (immediate) AppUpdateType.IMMEDIATE else AppUpdateType.FLEXIBLE
      updates.appUpdateInfo
        .addOnSuccessListener { info ->
          updates.startUpdateFlow(info, activity, AppUpdateOptions.defaultOptions(type))
            .addOnSuccessListener { result -> promise.resolve(result == Activity.RESULT_OK) }
            .addOnFailureListener { error ->
              Log.w(TAG, "Could not start the update", error)
              promise.resolve(false)
            }
        }
        .addOnFailureListener { error ->
          Log.i(TAG, "Play has no answer about updates: ${error.message}")
          promise.resolve(false)
        }
    }.runOnQueue(Queues.MAIN)

    /** Installs what has been downloaded, which restarts the app. */
    AsyncFunction("complete") {
      manager?.completeUpdate()
      Unit
    }

    OnDestroy {
      manager?.unregisterListener(listener)
      manager = null
    }
  }

  private companion object {
    const val TAG = "AppUpdates"
    const val DOWNLOADED = "onDownloaded"
  }
}
