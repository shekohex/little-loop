package me.shadykhalifa.littleloop.lan

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import java.util.concurrent.CompletableFuture

/**
 * Keeps the child device's server alive while "Allow the parent's phone to manage
 * this device" is on: a foreground service of type `connectedDevice` with one
 * quiet, ongoing notification. It is not restarted by the system after the
 * process is killed; opening the app starts it again if the switch is on.
 */
class LanService : Service() {
  companion object {
    private const val TAG = "LittleLoopLan"
    private const val CHANNEL = "littleloop-lan"
    private const val NOTIFICATION = 4821
    @Volatile var title = "LittleLoop"
    @Volatile var text = ""
    @Volatile var ready: CompletableFuture<Int>? = null

    fun start(context: Context) {
      val intent = Intent(context, LanService::class.java)
      context.startForegroundService(intent)
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, LanService::class.java))
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    Peers.init(this)
    val notification = notification()
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    } else {
      startForeground(NOTIFICATION, notification)
    }
    try {
      val port = LanServer.start()
      Discovery.register(this, Peers.deviceId(), port)
      ready?.complete(port)
    } catch (error: Exception) {
      Log.e(TAG, "could not start the server", error)
      ready?.completeExceptionally(error)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    Discovery.unregister(this)
    LanServer.stop()
    super.onDestroy()
  }

  private fun notification(): Notification {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= 26) {
      val channel = NotificationChannel(CHANNEL, title, NotificationManager.IMPORTANCE_LOW).apply {
        setShowBadge(false)
        setSound(null, null)
        enableVibration(false)
      }
      manager.createNotificationChannel(channel)
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    return Notification.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.ic_lan_service)
      .setContentTitle(title)
      .setContentText(text)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setContentIntent(open)
      .build()
  }
}
