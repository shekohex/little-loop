package me.shadykhalifa.littleloop.lan

import android.util.Log
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection

/** Why a request to a child device did not get an answer. */
class LanFailure(val code: String, message: String) : IOException(message)

/** A child device as the grown-up phone knows it: where it may be, and the key it must have. */
class Target(val hosts: List<String>, val port: Int, val fingerprint: String)

/**
 * The grown-up phone's side: HTTPS to a child device with the phone's own client
 * key, accepting only the server key that came from the pairing QR code. The
 * hostname is not checked because the key is: an address on a home network
 * means nothing and can change.
 */
/** True only when the pinned trust manager refused the device's certificate. */
internal fun isPinMismatch(error: Throwable?): Boolean {
  var cause = error
  var depth = 0
  while (cause != null && depth < 8) {
    if (cause is java.security.cert.CertificateException && cause.message?.contains("key does not match") == true) return true
    cause = cause.cause
    depth += 1
  }
  return false
}

object LanClient {
  private const val TAG = "LittleLoopLan"
  private val verifier = HostnameVerifier { _, _ -> true }
  private val lastGood = ConcurrentHashMap<String, String>()

  fun open(
    target: Target,
    method: String,
    pathAndQuery: String,
    connectMs: Int,
    readMs: Int,
    prepare: (HttpsURLConnection) -> Unit = {},
  ): HttpsURLConnection {
    val context = Identity.clientContext(target.fingerprint)
    val key = target.fingerprint
    val ordered = target.hosts.sortedBy { if (it == lastGood[key]) 0 else 1 }
    var pinFailed = false
    var last: Exception? = null
    for (host in ordered) {
      val connection = URL("https://${if (host.contains(':')) "[$host]" else host}:${target.port}$pathAndQuery")
        .openConnection() as HttpsURLConnection
      connection.sslSocketFactory = context.socketFactory
      connection.hostnameVerifier = verifier
      connection.requestMethod = method
      connection.connectTimeout = connectMs
      connection.readTimeout = readMs
      connection.useCaches = false
      connection.instanceFollowRedirects = false
      prepare(connection)
      try {
        connection.connect()
        lastGood[key] = host
        return connection
      } catch (error: javax.net.ssl.SSLException) {
        // Only our own pin check counts as a changed key; a dropped handshake is just "no answer".
        if (isPinMismatch(error)) pinFailed = true
        last = error
        Log.d(TAG, "TLS to $host:${target.port} failed: ${error.javaClass.simpleName}: ${error.message}")
        connection.disconnect()
      } catch (error: IOException) {
        last = error
        Log.d(TAG, "connect to $host:${target.port} failed: ${error.javaClass.simpleName}: ${error.message}")
        connection.disconnect()
      }
    }
    Log.d(TAG, "no answer from ${ordered.size} address(es): ${last?.message}")
    throw LanFailure(if (pinFailed) "pin-mismatch" else "unreachable", last?.message ?: "no address")
  }
}

/**
 * A plain-HTTP server on 127.0.0.1 only, for the image and video loaders that
 * cannot present a client key. Every request must carry this run's random token
 * in its path; it then relays GETs of `/v1/media/...` to the chosen child device
 * over the pinned TLS connection, ranges included.
 */
object LoopbackProxy {
  private const val TAG = "LittleLoopLan"
  private var server: ServerSocket? = null
  private val token: String = ByteArray(16).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
  @Volatile private var targets: Map<String, Target> = emptyMap()
  private val pool = Executors.newCachedThreadPool()

  fun setTargets(next: Map<String, Target>) { targets = next }

  @Synchronized
  fun base(): String {
    val socket = server ?: ServerSocket(0, 32, java.net.InetAddress.getByName("127.0.0.1")).also { created ->
      server = created
      Thread({
        while (!created.isClosed) {
          val client = try { created.accept() } catch (error: Exception) { continue }
          pool.execute { try { serve(client) } finally { runCatching { client.close() } } }
        }
      }, "littleloop-lan-proxy").also { it.isDaemon = true; it.start() }
    }
    return "http://127.0.0.1:${socket.localPort}/$token"
  }

  private fun fail(out: OutputStream, status: Int) {
    Http.writeHead(out, status, emptyMap(), 0, false)
    out.flush()
  }

  private fun serve(socket: Socket) {
    socket.soTimeout = 30_000
    val input = java.io.BufferedInputStream(socket.getInputStream())
    val output = java.io.BufferedOutputStream(socket.getOutputStream())
    val request = try { Http.readRequest(input) } catch (error: Exception) { null } ?: return
    // /<token>/<deviceId>/v1/media/...
    val segments = request.path.split('/')
    val tokenGiven = segments.getOrNull(1).orEmpty()
    if (!Identity.same(tokenGiven, token)) { fail(output, 403); return }
    if (request.method != "GET" && request.method != "HEAD") { fail(output, 405); return }
    val target = targets[segments.getOrNull(2).orEmpty()]
    val rest = "/" + segments.drop(3).joinToString("/")
    if (target == null || !rest.startsWith("/v1/media/")) { fail(output, 404); return }
    val connection = try {
      LanClient.open(target, request.method, rest + if (request.query.isEmpty()) "" else "?${request.query}", 3000, 30_000) { connection ->
        request.headers["range"]?.let { connection.setRequestProperty("Range", it) }
        request.headers["if-none-match"]?.let { connection.setRequestProperty("If-None-Match", it) }
      }
    } catch (error: LanFailure) {
      fail(output, 504); return
    }
    try {
      val status = connection.responseCode
      val headers = HashMap<String, String>()
      for (name in listOf("Content-Type", "Content-Range", "Accept-Ranges", "Cache-Control", "ETag")) {
        connection.getHeaderField(name)?.let { headers[name] = it }
      }
      val length = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: 0L
      Http.writeHead(output, status, headers, if (request.method == "HEAD") length else length, false)
      if (request.method != "HEAD" && status != 304 && status != 204) {
        val body: InputStream? = if (status >= 400) connection.errorStream else connection.inputStream
        if (body != null) body.use { Http.copy(it, output, length) }
      }
      output.flush()
    } catch (error: IOException) {
      Log.d(TAG, "proxy relay ended: ${error.message}")
    } finally {
      connection.disconnect()
    }
  }
}

/** A request from JavaScript, made natively so a big body never passes through the bridge. */
object LanRequests {
  fun perform(options: Map<String, Any?>, progress: (Long) -> Unit): Map<String, Any?> {
    val hosts = (options["hosts"] as List<*>).map { it.toString() }
    val target = Target(hosts, (options["port"] as Number).toInt(), options["fingerprint"] as String)
    val method = options["method"] as String
    val path = options["path"] as String
    val timeout = (options["timeoutMs"] as? Number)?.toInt() ?: 30_000
    val connectMs = (options["connectMs"] as? Number)?.toInt() ?: 3_000
    val headers = (options["headers"] as? Map<*, *>)?.mapKeys { it.key.toString() }?.mapValues { it.value.toString() } ?: emptyMap()
    val bodyText = options["bodyText"] as? String
    val bodyFile = options["bodyFile"] as? String
    val offset = (options["bodyOffset"] as? Number)?.toLong() ?: 0L
    val length = (options["bodyLength"] as? Number)?.toLong()

    val bytes = bodyText?.toByteArray(Charsets.UTF_8)
    val file = bodyFile?.let { File(it.removePrefix("file://")) }
    val total = bytes?.size?.toLong() ?: file?.let { minOf(length ?: (it.length() - offset), it.length() - offset) } ?: 0L

    val connection = LanClient.open(target, method, path, connectMs, timeout) { prepared ->
      for ((name, value) in headers) prepared.setRequestProperty(name, value)
      if (bytes != null || file != null) {
        prepared.doOutput = true
        prepared.setFixedLengthStreamingMode(total)
      }
    }
    try {
      if (bytes != null || file != null) {
        connection.outputStream.use { out ->
          if (bytes != null) out.write(bytes)
          else java.io.RandomAccessFile(file!!, "r").use { handle ->
            handle.seek(offset)
            val buffer = ByteArray(64 * 1024)
            var left = total
            var sent = 0L
            while (left > 0) {
              val read = handle.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
              if (read < 0) throw IOException("file ended early")
              out.write(buffer, 0, read)
              left -= read
              sent += read
              progress(sent)
            }
          }
        }
      }
      val status = connection.responseCode
      val stream = if (status >= 400) connection.errorStream else connection.inputStream
      val text = stream?.use { String(it.readBytes(), Charsets.UTF_8) } ?: ""
      val out = HashMap<String, Any?>()
      out["status"] = status
      out["bodyText"] = text
      return out
    } catch (error: LanFailure) {
      throw error
    } catch (error: javax.net.ssl.SSLException) {
      throw LanFailure(if (isPinMismatch(error)) "pin-mismatch" else "unreachable", error.message ?: "tls")
    } catch (error: IOException) {
      throw LanFailure("unreachable", error.message ?: "io")
    } finally {
      connection.disconnect()
    }
  }
}
