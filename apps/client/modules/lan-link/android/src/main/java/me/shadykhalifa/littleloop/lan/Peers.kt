package me.shadykhalifa.littleloop.lan

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom
import java.util.UUID

/**
 * What the child device remembers about LAN access: its own id, the port it
 * likes, and the phones that may manage it. Kept in the app's `no_backup`
 * directory, which Android never copies, next to a keystore key that cannot be
 * copied either, so a restored install starts with no paired phones.
 */
object Peers {
  data class Peer(
    val id: String,
    val name: String,
    val fingerprint: String,
    val platform: String,
    val pairedAt: Long,
    var lastSeen: Long,
  )

  class Offer(val secret: String, val deviceName: String, val expiresAt: Long) {
    var misses = 0
  }

  private lateinit var file: File
  private var deviceId = ""
  private var port = 0
  private val peers = mutableListOf<Peer>()
  @Volatile private var offer: Offer? = null
  private val random = SecureRandom()

  @Synchronized
  fun init(context: Context) {
    if (::file.isInitialized) return
    val directory = File(context.noBackupFilesDir, "lan").apply { mkdirs() }
    file = File(directory, "peers.json")
    val json = if (file.exists()) runCatching { JSONObject(file.readText()) }.getOrNull() else null
    deviceId = json?.optString("deviceId").orEmpty().ifEmpty { UUID.randomUUID().toString() }
    port = json?.optInt("port", 0) ?: 0
    val list = json?.optJSONArray("peers") ?: JSONArray()
    for (index in 0 until list.length()) {
      val item = list.getJSONObject(index)
      peers.add(
        Peer(
          item.getString("id"),
          item.getString("name"),
          item.getString("fingerprint"),
          item.optString("platform", "android"),
          item.optLong("pairedAt"),
          item.optLong("lastSeen"),
        ),
      )
    }
    save()
  }

  private fun save() {
    val list = JSONArray()
    peers.forEach {
      list.put(
        JSONObject()
          .put("id", it.id).put("name", it.name).put("fingerprint", it.fingerprint)
          .put("platform", it.platform).put("pairedAt", it.pairedAt).put("lastSeen", it.lastSeen),
      )
    }
    val text = JSONObject().put("deviceId", deviceId).put("port", port).put("peers", list).toString()
    val temporary = File(file.parentFile, "peers.json.tmp")
    temporary.writeText(text)
    temporary.renameTo(file)
  }

  fun deviceId() = deviceId
  @Synchronized fun preferredPort() = port
  @Synchronized fun rememberPort(value: Int) { port = value; save() }

  @Synchronized fun list(): List<Peer> = peers.toList()

  @Synchronized fun find(fingerprint: String): Peer? =
    peers.firstOrNull { Identity.same(it.fingerprint, fingerprint) }

  @Synchronized fun touch(peer: Peer) {
    val now = System.currentTimeMillis()
    if (now - peer.lastSeen > 60_000) { peer.lastSeen = now; save() }
  }

  @Synchronized fun remove(id: String): Boolean {
    val gone = peers.removeAll { it.id == id }
    if (gone) save()
    return gone
  }

  /** Every paired phone and this device's id, gone: a fresh start for "Delete all my data". */
  @Synchronized fun eraseAll() {
    peers.clear()
    offer = null
    port = 0
    deviceId = UUID.randomUUID().toString()
    save()
  }

  @Synchronized fun rename(id: String, name: String) {
    val index = peers.indexOfFirst { it.id == id }
    if (index >= 0) { peers[index] = peers[index].copy(name = name.take(60)); save() }
  }

  fun newOffer(deviceName: String): Offer {
    val bytes = ByteArray(16).also { random.nextBytes(it) }
    val secret = android.util.Base64.encodeToString(
      bytes,
      android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING or android.util.Base64.NO_WRAP,
    )
    return Offer(secret, deviceName, System.currentTimeMillis() + 10 * 60_000).also { offer = it }
  }

  fun cancelOffer() { offer = null }

  /** The secret works once, for ten minutes, and five wrong guesses burn it. */
  @Synchronized fun redeem(secret: String, fingerprint: String, name: String, platform: String): Peer? {
    val current = offer ?: return null
    if (System.currentTimeMillis() > current.expiresAt) { offer = null; return null }
    if (!Identity.same(current.secret, secret)) {
      current.misses += 1
      if (current.misses >= 5) offer = null
      return null
    }
    offer = null
    peers.removeAll { Identity.same(it.fingerprint, fingerprint) }
    val now = System.currentTimeMillis()
    val peer = Peer(UUID.randomUUID().toString(), name.trim().take(60).ifEmpty { "Phone" }, fingerprint, platform.take(20), now, now)
    peers.add(peer)
    save()
    return peer
  }
}
