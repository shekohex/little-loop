package me.shadykhalifa.littleloop.lan

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.math.BigInteger
import java.net.Socket
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.Principal
import java.security.PrivateKey
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.security.spec.ECGenParameterSpec
import java.util.Date
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.X509KeyManager
import javax.net.ssl.X509TrustManager
import javax.security.auth.x500.X500Principal

/**
 * This install's TLS identity: an EC P-256 key pair that lives in the Android
 * Keystore (it cannot be read out, and is never in a backup), with the
 * self-signed certificate the keystore made for it. Nothing here trusts a
 * certificate authority. Both sides pin the other's public key instead:
 *
 * - the grown-up phone pins the child device's key from the pairing QR code;
 * - the child device pins each paired phone's key, learned during pairing from
 *   the client certificate of the TLS connection that carried the secret.
 *
 * A "fingerprint" is the unpadded base64url SHA-256 of the DER public key.
 */
object Identity {
  private const val PROVIDER = "AndroidKeyStore"
  const val SERVER_ALIAS = "littleloop-lan-server"
  const val CLIENT_ALIAS = "littleloop-lan-client"

  private fun store(): KeyStore = KeyStore.getInstance(PROVIDER).apply { load(null) }

  /** Deletes both key pairs; the next use makes new ones. */
  @Synchronized
  fun erase() {
    val keys = store()
    for (alias in listOf(SERVER_ALIAS, CLIENT_ALIAS)) {
      if (keys.containsAlias(alias)) keys.deleteEntry(alias)
    }
  }

  @Synchronized
  fun certificate(alias: String): X509Certificate {
    val keys = store()
    if (!keys.containsAlias(alias)) {
      val now = System.currentTimeMillis()
      val spec = KeyGenParameterSpec.Builder(
        alias,
        KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY,
      )
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
        .setDigests(
          KeyProperties.DIGEST_NONE,
          KeyProperties.DIGEST_SHA256,
          KeyProperties.DIGEST_SHA384,
          KeyProperties.DIGEST_SHA512,
        )
        .setCertificateSubject(X500Principal("CN=LittleLoop"))
        .setCertificateSerialNumber(BigInteger.valueOf(now))
        .setCertificateNotBefore(Date(now - 24L * 3600 * 1000))
        .setCertificateNotAfter(Date(now + 30L * 365 * 24 * 3600 * 1000))
        .build()
      KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER)
        .apply { initialize(spec) }
        .generateKeyPair()
    }
    return keys.getCertificate(alias) as X509Certificate
  }

  fun fingerprint(certificate: X509Certificate): String =
    Base64.encodeToString(
      MessageDigest.getInstance("SHA-256").digest(certificate.publicKey.encoded),
      Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
    )

  fun fingerprintOf(alias: String) = fingerprint(certificate(alias))

  fun same(a: String, b: String) =
    MessageDigest.isEqual(a.toByteArray(Charsets.UTF_8), b.toByteArray(Charsets.UTF_8))

  /** Always offers the one key, whatever type the handshake asks for. */
  private class OneKey(private val alias: String) : X509KeyManager {
    private val chain: Array<X509Certificate> by lazy {
      store().getCertificateChain(alias).map { it as X509Certificate }.toTypedArray()
    }
    private val key: PrivateKey by lazy { store().getKey(alias, null) as PrivateKey }

    override fun getClientAliases(keyType: String?, issuers: Array<out Principal>?) = arrayOf(alias)
    override fun chooseClientAlias(keyType: Array<out String>?, issuers: Array<out Principal>?, socket: Socket?) = alias
    override fun getServerAliases(keyType: String?, issuers: Array<out Principal>?) = arrayOf(alias)
    override fun chooseServerAlias(keyType: String?, issuers: Array<out Principal>?, socket: Socket?) = alias
    override fun getCertificateChain(alias: String?) = chain
    override fun getPrivateKey(alias: String?) = key
  }

  /**
   * The child device. Any client certificate is accepted by TLS (the handshake
   * still proves the client holds its key); whether it is a paired phone is
   * decided per request, from its fingerprint.
   */
  fun serverContext(): SSLContext {
    certificate(SERVER_ALIAS)
    val acceptAnyClient = object : X509TrustManager {
      override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
      override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
        throw CertificateException("a server does not trust servers")
      }
      override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
    }
    return SSLContext.getInstance("TLS").apply {
      init(arrayOf(OneKey(SERVER_ALIAS)), arrayOf<TrustManager>(acceptAnyClient), null)
    }
  }

  /** The grown-up phone: shows its own key and accepts one server key only. */
  fun clientContext(pinned: String): SSLContext {
    certificate(CLIENT_ALIAS)
    val pin = object : X509TrustManager {
      override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {
        throw CertificateException("a client does not trust clients")
      }
      override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
        val leaf = chain?.firstOrNull() ?: throw CertificateException("no certificate")
        if (!same(fingerprint(leaf), pinned)) throw CertificateException("key does not match the pairing")
      }
      override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
    }
    return SSLContext.getInstance("TLS").apply {
      init(arrayOf(OneKey(CLIENT_ALIAS)), arrayOf<TrustManager>(pin), null)
    }
  }
}
