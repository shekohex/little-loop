package me.shadykhalifa.littleloop.lan

import android.util.Base64
import android.util.Log
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.RandomAccessFile
import java.net.InetSocketAddress
import java.security.cert.X509Certificate
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLPeerUnverifiedException
import javax.net.ssl.SSLServerSocket
import javax.net.ssl.SSLSocket

/** What the JavaScript side answers a forwarded request with. */
class JsResponse(val status: Int, val headers: Map<String, String>, val text: String?, val filePath: String?)

/**
 * The child device's HTTPS server (`/v1/...`). TLS carries the identity: a client
 * is a paired phone only if its certificate's public key is in `Peers`, and that
 * is checked on every request, so removing a phone cuts it off at once, even on
 * a connection that is already open.
 *
 * Natively handled: pairing (the one route open to an unknown key, which must
 * still present one) and the byte streams of a resumable upload. Everything else
 * is forwarded to JavaScript, which owns the library and its rules.
 */
object LanServer {
  private const val TAG = "LittleLoopLan"
  private const val MAX_INLINE_BODY = 6L * 1024 * 1024
  private const val MAX_CONNECTIONS = 16

  /** Called with each forwarded request; set by the module while JavaScript runs. */
  @Volatile var forward: ((Map<String, Any?>) -> Unit)? = null
  /** Where resumable uploads are staged: `<id>.part` and `<id>.size`. */
  @Volatile var uploadsDirectory: File? = null
  @Volatile var onPaired: ((Peers.Peer) -> Unit)? = null

  private val pending = ConcurrentHashMap<String, CompletableFuture<JsResponse>>()
  private var serverSocket: SSLServerSocket? = null
  private var acceptThread: Thread? = null
  private val pool = Executors.newCachedThreadPool()
  private val slots = Semaphore(MAX_CONNECTIONS)
  private val open = ConcurrentHashMap.newKeySet<SSLSocket>()
  private val counter = java.util.concurrent.atomic.AtomicLong()

  @Synchronized
  fun start(): Int {
    serverSocket?.let { return it.localPort }
    val factory = Identity.serverContext().serverSocketFactory
    val preferred = Peers.preferredPort()
    val socket = try {
      factory.createServerSocket(preferred, 16) as SSLServerSocket
    } catch (error: Exception) {
      factory.createServerSocket(0, 16) as SSLServerSocket
    }
    socket.wantClientAuth = true
    socket.enabledProtocols = socket.supportedProtocols.filter { it == "TLSv1.3" || it == "TLSv1.2" }.toTypedArray()
    Peers.rememberPort(socket.localPort)
    serverSocket = socket
    acceptThread = Thread({ acceptLoop(socket) }, "littleloop-lan-accept").also { it.isDaemon = true; it.start() }
    Log.i(TAG, "server listening on ${socket.localPort}")
    return socket.localPort
  }

  @Synchronized
  fun stop() {
    runCatching { serverSocket?.close() }
    serverSocket = null
    open.forEach { runCatching { it.close() } }
    open.clear()
    pending.values.forEach { it.complete(JsResponse(503, emptyMap(), "{\"error\":\"stopped\"}", null)) }
    pending.clear()
    Log.i(TAG, "server stopped")
  }

  fun port() = serverSocket?.localPort ?: 0
  fun running() = serverSocket != null

  /** Disconnects a phone that was just removed, so no open connection outlives it. */
  fun dropConnectionsOf(fingerprint: String) {
    open.toList().forEach { socket ->
      val fp = runCatching { fingerprintOf(socket) }.getOrNull()
      if (fp != null && Identity.same(fp, fingerprint)) runCatching { socket.close() }
    }
  }

  fun answer(id: String, response: JsResponse) {
    pending.remove(id)?.complete(response)
  }

  private fun fingerprintOf(socket: SSLSocket): String? = try {
    (socket.session.peerCertificates.firstOrNull() as? X509Certificate)?.let { Identity.fingerprint(it) }
  } catch (error: SSLPeerUnverifiedException) {
    null
  }

  private fun acceptLoop(socket: SSLServerSocket) {
    while (!socket.isClosed) {
      val client = try {
        socket.accept() as SSLSocket
      } catch (error: Exception) {
        if (!socket.isClosed) Log.w(TAG, "accept failed: ${error.message}")
        continue
      }
      if (!slots.tryAcquire()) { runCatching { client.close() }; continue }
      pool.execute {
        try { serve(client) } finally { open.remove(client); runCatching { client.close() }; slots.release() }
      }
    }
  }

  private fun serve(socket: SSLSocket) {
    open.add(socket)
    val fingerprint: String?
    try {
      socket.soTimeout = 10_000
      socket.startHandshake()
      fingerprint = fingerprintOf(socket)
    } catch (error: Exception) {
      Log.d(TAG, "handshake failed: ${error.message}")
      return
    }
    socket.soTimeout = 60_000
    val input = BufferedInputStream(socket.inputStream, 32 * 1024)
    val output = BufferedOutputStream(socket.outputStream, 32 * 1024)
    while (true) {
      val request = try {
        Http.readRequest(input) ?: return
      } catch (error: BadRequest) {
        json(output, error.status, "{\"error\":\"bad-request\"}", false); return
      } catch (error: Exception) {
        return
      }
      val keep = try { handle(request, fingerprint, input, output) } catch (error: java.io.IOException) { return }
      if (!keep || !request.keepAlive) return
    }
  }

  private fun json(out: java.io.OutputStream, status: Int, body: String, keepAlive: Boolean) {
    val bytes = body.toByteArray(Charsets.UTF_8)
    Http.writeHead(out, status, mapOf("Content-Type" to "application/json; charset=utf-8"), bytes.size.toLong(), keepAlive)
    out.write(bytes)
    out.flush()
  }

  /** Returns whether the connection can carry another request. */
  private fun handle(request: HttpRequest, fingerprint: String?, input: java.io.InputStream, out: java.io.OutputStream): Boolean {
    // Pairing: the one route a key we do not know yet may call. It needs the secret.
    if (request.method == "POST" && request.path == "/v1/pair") return pair(request, fingerprint, input, out)

    val peer = fingerprint?.let { Peers.find(it) }
    if (peer == null) {
      // Nothing is revealed: no body is read, and the answer is the same for every unknown key.
      json(out, 401, "{\"error\":\"unauthorized\"}", false)
      return false
    }
    Peers.touch(peer)

    val upload = Regex("^/v1/uploads/([0-9a-fA-F-]{36})/bytes$").matchEntire(request.path)
    if (request.method == "PUT" && upload != null) return receive(upload.groupValues[1].lowercase(), request, input, out)

    if (request.contentLength > MAX_INLINE_BODY) {
      json(out, 413, "{\"error\":\"too-large\"}", false); return false
    }
    val body = if (request.contentLength > 0) Http.readBody(input, request.contentLength) else ByteArray(0)
    val sink = forward
    if (sink == null) { json(out, 503, "{\"error\":\"asleep\"}", true); return true }

    val id = "r${counter.incrementAndGet()}"
    val future = CompletableFuture<JsResponse>()
    pending[id] = future
    val contentType = request.headers["content-type"].orEmpty()
    val event = HashMap<String, Any?>()
    event["id"] = id
    event["method"] = request.method
    event["path"] = request.path
    event["query"] = request.query
    event["peerId"] = peer.id
    event["headers"] = mapOf(
      "content-type" to contentType,
      "range" to request.headers["range"],
      "if-none-match" to request.headers["if-none-match"],
    ).filterValues { it != null }
    if (body.isNotEmpty()) {
      if (contentType.startsWith("application/json")) event["bodyText"] = String(body, Charsets.UTF_8)
      else event["bodyBase64"] = Base64.encodeToString(body, Base64.NO_WRAP)
    }
    sink(event)
    val response = try {
      future.get(60, TimeUnit.SECONDS)
    } catch (error: Exception) {
      pending.remove(id)
      JsResponse(504, emptyMap(), "{\"error\":\"timeout\"}", null)
    }
    return respond(request, response, out)
  }

  private fun respond(request: HttpRequest, response: JsResponse, out: java.io.OutputStream): Boolean {
    val keep = request.keepAlive
    val file = response.filePath?.let { File(it) }
    if (file == null || !file.isFile) {
      val status = if (file != null) 404 else response.status
      val bytes = (if (file != null) "{\"error\":\"not-found\"}" else response.text.orEmpty()).toByteArray(Charsets.UTF_8)
      val headers = HashMap(response.headers)
      if (!headers.containsKey("Content-Type")) headers["Content-Type"] = "application/json; charset=utf-8"
      Http.writeHead(out, status, headers, if (status == 204 || status == 304) 0 else bytes.size.toLong(), keep)
      if (request.method != "HEAD" && status != 204 && status != 304) out.write(bytes)
      out.flush()
      return keep
    }
    val size = file.length()
    val headers = HashMap(response.headers)
    headers["Accept-Ranges"] = "bytes"
    val rangeHeader = request.headers["range"]
    val range = Http.parseRange(rangeHeader, size)
    if (rangeHeader != null && range == null && rangeHeader.startsWith("bytes=")) {
      headers["Content-Range"] = "bytes */$size"
      Http.writeHead(out, 416, headers, 0, keep); out.flush(); return keep
    }
    val from = range?.first ?: 0L
    val count = if (range != null) range.last - range.first + 1 else size
    if (range != null) headers["Content-Range"] = "bytes ${range.first}-${range.last}/$size"
    Http.writeHead(out, if (range != null) 206 else 200, headers, count, keep)
    if (request.method != "HEAD") {
      RandomAccessFile(file, "r").use { handle ->
        handle.seek(from)
        Http.copy(java.nio.channels.Channels.newInputStream(handle.channel), out, count)
      }
    }
    out.flush()
    return keep
  }

  private fun pair(request: HttpRequest, fingerprint: String?, input: java.io.InputStream, out: java.io.OutputStream): Boolean {
    if (request.contentLength > 4096) { json(out, 413, "{\"error\":\"too-large\"}", false); return false }
    val body = if (request.contentLength > 0) Http.readBody(input, request.contentLength) else ByteArray(0)
    if (fingerprint == null) { json(out, 400, "{\"error\":\"client-key-required\"}", false); return false }
    val parsed = runCatching { JSONObject(String(body, Charsets.UTF_8)) }.getOrNull()
    val secret = parsed?.optString("secret").orEmpty()
    val peer = if (secret.isEmpty()) null
    else Peers.redeem(secret, fingerprint, parsed?.optString("name").orEmpty(), parsed?.optString("platform").orEmpty())
    if (peer == null) {
      Log.w(TAG, "pairing refused")
      json(out, 401, "{\"error\":\"unauthorized\"}", false)
      return false
    }
    Log.i(TAG, "paired a phone")
    onPaired?.invoke(peer)
    json(
      out, 200,
      JSONObject().put("deviceId", Peers.deviceId()).put("peerId", peer.id).toString(),
      request.keepAlive,
    )
    return request.keepAlive
  }

  /**
   * `PUT /v1/uploads/<id>/bytes` with `X-Offset`: appends the body to the staged
   * file when the offset is exactly what is already there. A retry that starts
   * from what the device reports is therefore always safe.
   */
  private fun receive(id: String, request: HttpRequest, input: java.io.InputStream, out: java.io.OutputStream): Boolean {
    val directory = uploadsDirectory
    val sizeFile = directory?.let { File(it, "$id.size") }
    val part = directory?.let { File(it, "$id.part") }
    val declared = sizeFile?.takeIf { it.isFile }?.readText()?.trim()?.toLongOrNull()
    if (part == null || declared == null || !part.isFile) {
      Http.skip(input, request.contentLength)
      json(out, 404, "{\"error\":\"not-found\"}", true); return true
    }
    val offset = request.headers["x-offset"]?.toLongOrNull()
    val have = part.length()
    if (offset == null || offset != have) {
      Http.skip(input, request.contentLength)
      json(out, 409, "{\"received\":$have}", true); return true
    }
    if (have + request.contentLength > declared) {
      Http.skip(input, request.contentLength)
      json(out, 413, "{\"error\":\"too-large\"}", true); return true
    }
    java.io.FileOutputStream(part, true).use { file ->
      val buffer = ByteArray(64 * 1024)
      var left = request.contentLength
      while (left > 0) {
        val read = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
        if (read < 0) throw java.io.EOFException()
        file.write(buffer, 0, read)
        left -= read
      }
    }
    json(out, 200, "{\"received\":${part.length()}}", request.keepAlive)
    return request.keepAlive
  }
}
