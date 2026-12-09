package me.shadykhalifa.littleloop.lan

import java.io.EOFException
import java.io.InputStream
import java.io.OutputStream

/** A small, strict HTTP/1.1 reader and writer: only what the LAN protocol uses. */
class HttpRequest(
  val method: String,
  val path: String,
  val query: String,
  val headers: Map<String, String>,
  val contentLength: Long,
  val keepAlive: Boolean,
)

class BadRequest(val status: Int, message: String) : Exception(message)

object Http {
  private const val MAX_LINE = 8192
  private const val MAX_HEADERS = 48

  private fun readLine(input: InputStream): String? {
    val bytes = java.io.ByteArrayOutputStream()
    while (true) {
      val value = input.read()
      if (value < 0) return if (bytes.size() == 0) null else throw EOFException()
      if (value == '\n'.code) break
      if (value != '\r'.code) bytes.write(value)
      if (bytes.size() > MAX_LINE) throw BadRequest(431, "line too long")
    }
    return bytes.toString(Charsets.ISO_8859_1.name())
  }

  /** `null` when the peer closed the connection between requests. */
  fun readRequest(input: InputStream): HttpRequest? {
    val first = readLine(input) ?: return null
    val parts = first.split(' ')
    if (parts.size != 3 || !parts[2].startsWith("HTTP/1.")) throw BadRequest(400, "bad request line")
    val target = parts[1]
    if (!target.startsWith("/") || target.contains("..")) throw BadRequest(400, "bad path")
    val headers = HashMap<String, String>()
    while (true) {
      val line = readLine(input) ?: throw EOFException()
      if (line.isEmpty()) break
      if (headers.size >= MAX_HEADERS) throw BadRequest(431, "too many headers")
      val colon = line.indexOf(':')
      if (colon <= 0) throw BadRequest(400, "bad header")
      headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
    }
    if (headers.containsKey("transfer-encoding")) throw BadRequest(501, "no chunked bodies")
    val length = headers["content-length"]?.toLongOrNull() ?: 0L
    if (length < 0) throw BadRequest(400, "bad length")
    val question = target.indexOf('?')
    val path = if (question < 0) target else target.substring(0, question)
    val query = if (question < 0) "" else target.substring(question + 1)
    val keepAlive = parts[2] == "HTTP/1.1" && !(headers["connection"]?.equals("close", true) ?: false)
    return HttpRequest(parts[0].uppercase(), path, query, headers, length, keepAlive)
  }

  fun readBody(input: InputStream, length: Long): ByteArray {
    val bytes = ByteArray(length.toInt())
    var done = 0
    while (done < bytes.size) {
      val count = input.read(bytes, done, bytes.size - done)
      if (count < 0) throw EOFException()
      done += count
    }
    return bytes
  }

  fun skip(input: InputStream, length: Long) {
    var left = length
    val sink = ByteArray(16 * 1024)
    while (left > 0) {
      val count = input.read(sink, 0, minOf(left, sink.size.toLong()).toInt())
      if (count < 0) throw EOFException()
      left -= count
    }
  }

  private val reasons = mapOf(
    200 to "OK", 204 to "No Content", 206 to "Partial Content", 304 to "Not Modified",
    400 to "Bad Request", 401 to "Unauthorized", 403 to "Forbidden", 404 to "Not Found",
    405 to "Method Not Allowed", 408 to "Request Timeout", 409 to "Conflict", 413 to "Payload Too Large",
    416 to "Range Not Satisfiable", 422 to "Unprocessable Entity", 429 to "Too Many Requests",
    431 to "Request Header Fields Too Large", 500 to "Internal Server Error", 501 to "Not Implemented",
    502 to "Bad Gateway", 503 to "Service Unavailable", 504 to "Gateway Timeout",
  )

  fun writeHead(out: OutputStream, status: Int, headers: Map<String, String>, length: Long, keepAlive: Boolean) {
    val builder = StringBuilder("HTTP/1.1 $status ${reasons[status] ?: "Status"}\r\n")
    for ((name, value) in headers) {
      if (name.equals("Cache-Control", true)) continue
      if (name.contains('\r') || name.contains('\n') || value.contains('\r') || value.contains('\n')) continue
      builder.append(name).append(": ").append(value).append("\r\n")
    }
    builder.append("Content-Length: ").append(length).append("\r\n")
    builder.append("Connection: ").append(if (keepAlive) "keep-alive" else "close").append("\r\n")
    builder.append("Cache-Control: ").append(headers["Cache-Control"] ?: "no-store").append("\r\n\r\n")
    out.write(builder.toString().toByteArray(Charsets.ISO_8859_1))
  }

  /** `a-b`, `a-` or `-n` of a file of `size` bytes; `null` means no or an unusable header. */
  fun parseRange(header: String?, size: Long): LongRange? {
    if (header == null || !header.startsWith("bytes=") || header.contains(',')) return null
    val spec = header.removePrefix("bytes=").trim()
    val dash = spec.indexOf('-')
    if (dash < 0) return null
    val from = spec.substring(0, dash)
    val to = spec.substring(dash + 1)
    return if (from.isEmpty()) {
      val last = to.toLongOrNull() ?: return null
      if (last <= 0) return null
      maxOf(size - last, 0)..(size - 1)
    } else {
      val start = from.toLongOrNull() ?: return null
      val end = if (to.isEmpty()) size - 1 else minOf(to.toLongOrNull() ?: return null, size - 1)
      if (start > end) return null
      start..end
    }
  }

  fun copy(from: InputStream, to: OutputStream, count: Long) {
    val buffer = ByteArray(64 * 1024)
    var left = count
    while (left > 0) {
      val read = from.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
      if (read < 0) throw EOFException()
      to.write(buffer, 0, read)
      left -= read
    }
  }
}
