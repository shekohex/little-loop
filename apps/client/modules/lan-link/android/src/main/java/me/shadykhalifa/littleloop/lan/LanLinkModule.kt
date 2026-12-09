package me.shadykhalifa.littleloop.lan

import android.util.Log
import android.content.Context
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
          Log.w("LittleLoopLan", "request failed: ${error.code}: ${error.message}")
          promise.reject("ERR_LAN_${error.code.uppercase().replace('-', '_')}", error.message, error)
        } catch (error: Exception) {
          Log.w("LittleLoopLan", "request failed", error)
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
