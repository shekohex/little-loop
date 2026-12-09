package me.shadykhalifa.littleloop.lan

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import java.net.Inet4Address
import java.net.NetworkInterface

/**
 * DNS-SD over multicast DNS, through Android's NsdManager, on the Wi-Fi the phone
 * is already on: `_littleloop._tcp` carries only a short beacon and a version in
 * its TXT record, never a name, a secret, a key or the device's id. The beacon is
 * the first 12 hex digits of a SHA-256 over the device id, so a listener on the
 * network cannot read the id from it, while a phone that was paired (and so knows
 * the id) can compute the same value and recognise the device. It needs no Wi-Fi scan and no
 * location, only the multicast lock (a normal permission). Whatever is found is
 * only a hint of where to knock: the pinned key decides who answers.
 */
object Discovery {
  private const val TAG = "LittleLoopLan"
  const val TYPE = "_littleloop._tcp."

  private var registration: NsdManager.RegistrationListener? = null
  private var browse: NsdManager.DiscoveryListener? = null
  private var lock: WifiManager.MulticastLock? = null
  private val resolving = java.util.ArrayDeque<NsdServiceInfo>()
  private var resolveBusy = false

  /** What the network sees of this device: not the id, only a short value derived from it. */
  fun beacon(deviceId: String): String =
    java.security.MessageDigest.getInstance("SHA-256")
      .digest("littleloop.beacon:$deviceId".toByteArray(Charsets.UTF_8))
      .take(6).joinToString("") { "%02x".format(it) }

  private fun manager(context: Context) = context.getSystemService(Context.NSD_SERVICE) as NsdManager

  /** The device's own IPv4 addresses on a LAN (private ranges), for the pairing QR code. */
  fun localAddresses(): List<String> = try {
    NetworkInterface.getNetworkInterfaces().toList()
      .filter { it.isUp && !it.isLoopback && !it.name.startsWith("rmnet") && !it.name.startsWith("ccmni") && !it.name.startsWith("v4-") }
      .flatMap { it.inetAddresses.toList() }
      .filterIsInstance<Inet4Address>()
      .filter { it.isSiteLocalAddress }
      .map { it.hostAddress.orEmpty() }
      .filter { it.isNotEmpty() }
  } catch (error: Exception) {
    emptyList()
  }

  @Synchronized
  fun register(context: Context, deviceId: String, port: Int) {
    unregister(context)
    val beacon = beacon(deviceId)
    val info = NsdServiceInfo().apply {
      serviceName = "LittleLoop-" + beacon.take(6)
      serviceType = TYPE
      setPort(port)
      setAttribute("b", beacon)
      setAttribute("v", "1")
    }
    val listener = object : NsdManager.RegistrationListener {
      override fun onServiceRegistered(info: NsdServiceInfo) { Trace.i(TAG, "NSD registered ${info.serviceName} on $port") }
      override fun onRegistrationFailed(info: NsdServiceInfo, code: Int) { Trace.w(TAG, "NSD registration failed: $code") }
      override fun onServiceUnregistered(info: NsdServiceInfo) { Trace.i(TAG, "NSD unregistered") }
      override fun onUnregistrationFailed(info: NsdServiceInfo, code: Int) { Trace.w(TAG, "NSD unregistration failed: $code") }
    }
    registration = listener
    manager(context).registerService(info, NsdManager.PROTOCOL_DNS_SD, listener)
  }

  @Synchronized
  fun unregister(context: Context) {
    registration?.let { runCatching { manager(context).unregisterService(it) } }
    registration = null
  }

  @Synchronized
  fun startBrowsing(context: Context, found: (Map<String, Any?>) -> Unit, lost: (String) -> Unit) {
    stopBrowsing(context)
    val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
    lock = wifi?.createMulticastLock("littleloop-nsd")?.apply { setReferenceCounted(false); runCatching { acquire() } }
    val nsd = manager(context)
    val listener = object : NsdManager.DiscoveryListener {
      override fun onDiscoveryStarted(type: String) { Trace.i(TAG, "NSD browsing for $type") }
      override fun onServiceFound(info: NsdServiceInfo) {
        Trace.i(TAG, "NSD found ${info.serviceName}")
        synchronized(resolving) { resolving.add(info) }
        next(nsd, found)
      }
      override fun onServiceLost(info: NsdServiceInfo) { Trace.i(TAG, "NSD lost ${info.serviceName}"); lost(info.serviceName) }
      override fun onDiscoveryStopped(type: String) { Trace.i(TAG, "NSD browse stopped") }
      override fun onStartDiscoveryFailed(type: String, code: Int) { Trace.w(TAG, "NSD browse failed: $code") }
      override fun onStopDiscoveryFailed(type: String, code: Int) {}
    }
    browse = listener
    nsd.discoverServices(TYPE, NsdManager.PROTOCOL_DNS_SD, listener)
  }

  /** NsdManager resolves one service at a time. */
  @Suppress("DEPRECATION")
  private fun next(nsd: NsdManager, found: (Map<String, Any?>) -> Unit) {
    val info = synchronized(resolving) {
      if (resolveBusy) return
      resolving.poll()?.also { resolveBusy = true } ?: return
    }
    nsd.resolveService(info, object : NsdManager.ResolveListener {
      override fun onResolveFailed(info: NsdServiceInfo, code: Int) {
        Trace.w(TAG, "NSD resolve failed: $code")
        synchronized(resolving) { resolveBusy = false }
        next(nsd, found)
      }
      override fun onServiceResolved(info: NsdServiceInfo) {
        val beacon = info.attributes["b"]?.toString(Charsets.UTF_8).orEmpty()
        val host = info.host?.hostAddress.orEmpty()
        Trace.i(TAG, "NSD resolved ${info.serviceName} at $host:${info.port}")
        if (beacon.isNotEmpty() && host.isNotEmpty()) {
          found(mapOf("name" to info.serviceName, "beacon" to beacon, "host" to host, "port" to info.port))
        }
        synchronized(resolving) { resolveBusy = false }
        next(nsd, found)
      }
    })
  }

  @Synchronized
  fun stopBrowsing(context: Context) {
    browse?.let { runCatching { manager(context).stopServiceDiscovery(it) } }
    browse = null
    runCatching { lock?.release() }
    lock = null
    synchronized(resolving) { resolving.clear(); resolveBusy = false }
  }
}
