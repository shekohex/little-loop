package me.shadykhalifa.littleloop.lan

import android.content.Context
import com.google.zxing.integration.android.IntentIntegrator
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * The bridge between the app and the LAN link (see `Identity`, `LanServer`,
 * `LanClient`, `Discovery`, `LanService`). The server side forwards requests to
 * JavaScript as `onRequest` events and takes the answer back through `respond`;
 * the client side makes pinned requests on a worker thread so a large upload never
 * touches the JavaScript thread.
 */
class LanLinkModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw IllegalStateException("no context")
  private val io = Executors.newCachedThreadPool()
  private var scanning: Promise? = null

  private fun serviceInfo(): Map<String, Any?>? {
    if (!LanServer.running()) return null
    return mapOf(
      "port" to LanServer.port(),
      "deviceId" to Peers.deviceId(),
      "fingerprint" to Identity.fingerprintOf(Identity.SERVER_ALIAS),
      "addresses" to Discovery.localAddresses(),
    )
  }

  override fun definition() = ModuleDefinition {
    Name("LanLink")
    Events("onRequest", "onPeersChanged", "onPeerFound", "onPeerLost", "onProgress")

    OnCreate {
      Peers.init(context)
      LanServer.forward = { event -> sendEvent("onRequest", event) }
      LanServer.onPaired = { peer -> sendEvent("onPeersChanged", mapOf("paired" to peer.id)) }
    }
    OnDestroy {
      LanServer.forward = null
      LanServer.onPaired = null
    }

    // ---- The child device ----

    AsyncFunction("startService") { options: Map<String, Any?>, promise: Promise ->
      io.execute {
        try {
          LanService.title = options["title"] as? String ?: "LittleLoop"
          LanService.text = options["text"] as? String ?: ""
          LanServer.uploadsDirectory = (options["uploadsDirectory"] as? String)?.let { File(it.removePrefix("file://")) }
          if (LanServer.running()) { promise.resolve(serviceInfo()); return@execute }
          val ready = CompletableFuture<Int>()
          LanService.ready = ready
          LanService.start(context)
          ready.get(10, TimeUnit.SECONDS)
          promise.resolve(serviceInfo())
        } catch (error: Exception) {
          promise.reject("ERR_LAN_START", error.message ?: "could not start", error)
        }
      }
    }

    AsyncFunction("stopService") {
      LanService.stop(context)
    }

    Function("serviceInfo") { serviceInfo() }

    /** What the network sees of a device with this id (see `Discovery.beacon`). */
    Function("beaconOf") { deviceId: String -> Discovery.beacon(deviceId) }

    /**
     * A QR scanner with no telemetry: ZXing's own capture screen. It asks for the
     * camera itself, only now, and answers with the text of the code, or `null`
     * when the grown-up went back or the camera was refused.
     */
    AsyncFunction("scanQr") { prompt: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      scanning?.resolve(null)
      scanning = promise
      val intent = IntentIntegrator(activity)
        .setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
        .setBeepEnabled(false)
        .setOrientationLocked(false)
        .setPrompt(prompt)
        .createScanIntent()
      activity.startActivityForResult(intent, IntentIntegrator.REQUEST_CODE)
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != IntentIntegrator.REQUEST_CODE) return@OnActivityResult
      val result = IntentIntegrator.parseActivityResult(payload.requestCode, payload.resultCode, payload.data)
      scanning?.resolve(result?.contents)
      scanning = null
    }

    Function("newPairingOffer") { deviceName: String ->
      val info = serviceInfo() ?: throw IllegalStateException("The service is not running")
      val offer = Peers.newOffer(deviceName)
      mapOf(
        "secret" to offer.secret,
        "expiresAt" to offer.expiresAt,
        "deviceId" to info["deviceId"],
        "fingerprint" to info["fingerprint"],
        "port" to info["port"],
        "addresses" to info["addresses"],
      )
    }

    Function("cancelPairingOffer") { Peers.cancelOffer() }

    /** "Delete all my data": stops the service, forgets every paired phone and throws the keys away. */
    AsyncFunction("eraseAll") { promise: Promise ->
      io.execute {
        try {
          LanService.stop(context)
          Peers.list().forEach { LanServer.dropConnectionsOf(it.fingerprint) }
          Peers.eraseAll()
          Identity.erase()
          // Then everything the app keeps: its keystore-backed settings (the mode, the PIN
          // records, the entitlement cache), its files (the library's database and videos,
          // the parent's cache and outbox, downloads) and its caches.
          context.getSharedPreferences("SecureStore", Context.MODE_PRIVATE).edit().clear().commit()
          for (directory in listOfNotNull(context.filesDir, context.noBackupFilesDir, context.cacheDir)) {
            directory.listFiles()?.forEach { it.deleteRecursively() }
          }
          promise.resolve(null)
        } catch (error: Exception) {
          promise.reject("ERR_LAN_ERASE", error.message ?: "could not erase", error)
        }
      }
    }

    Function("peers") {
      Peers.list().map {
        mapOf("id" to it.id, "name" to it.name, "platform" to it.platform, "pairedAt" to it.pairedAt, "lastSeen" to it.lastSeen)
      }
    }

    Function("removePeer") { id: String ->
      val peer = Peers.list().firstOrNull { it.id == id }
      val gone = Peers.remove(id)
      if (peer != null) LanServer.dropConnectionsOf(peer.fingerprint)
      if (gone) sendEvent("onPeersChanged", mapOf("removed" to id))
      gone
    }

    Function("renamePeer") { id: String, name: String ->
      Peers.rename(id, name)
      sendEvent("onPeersChanged", mapOf("renamed" to id))
    }

    Function("respond") { id: String, status: Int, headers: Map<String, String>?, text: String?, filePath: String? ->
      LanServer.answer(id, JsResponse(status, headers ?: emptyMap(), text, filePath?.removePrefix("file://")))
    }

    // ---- The grown-up phone ----

    Function("clientFingerprint") { Identity.fingerprintOf(Identity.CLIENT_ALIAS) }

    AsyncFunction("request") { options: Map<String, Any?>, promise: Promise ->
      io.execute {
        val requestId = options["requestId"] as? String
        var lastEvent = 0L
        try {
          promise.resolve(
            LanRequests.perform(options) { sent ->
              val now = System.currentTimeMillis()
              if (requestId != null && now - lastEvent > 200) {
                lastEvent = now
                sendEvent("onProgress", mapOf("requestId" to requestId, "sent" to sent))
              }
            },
          )
        } catch (error: LanFailure) {
          Trace.w("LittleLoopLan", "request failed: ${error.code}: ${error.message}")
          promise.reject("ERR_LAN_${error.code.uppercase().replace('-', '_')}", error.message, error)
        } catch (error: Exception) {
          Trace.w("LittleLoopLan", "request failed", error)
          promise.reject("ERR_LAN_UNREACHABLE", error.message ?: "failed", error)
        }
      }
    }

    Function("startDiscovery") {
      Discovery.startBrowsing(
        context,
        { found -> sendEvent("onPeerFound", found) },
        { name -> sendEvent("onPeerLost", mapOf("name" to name)) },
      )
    }
    Function("stopDiscovery") { Discovery.stopBrowsing(context) }

    Function("setProxyTargets") { targets: List<Map<String, Any?>> ->
      LoopbackProxy.setTargets(
        targets.associate { entry ->
          entry["deviceId"] as String to Target(
            (entry["hosts"] as List<*>).map { it.toString() },
            (entry["port"] as Number).toInt(),
            entry["fingerprint"] as String,
          )
        },
      )
    }
    Function("proxyBase") { LoopbackProxy.base() }
  }
}
