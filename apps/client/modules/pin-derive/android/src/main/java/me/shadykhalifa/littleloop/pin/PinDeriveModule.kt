package me.shadykhalifa.littleloop.pin

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/** PBKDF2-SHA256 from the platform, off the JavaScript thread. */
class PinDeriveModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PinDerive")

    AsyncFunction("derive") { pin: String, salt: ByteArray, rounds: Int ->
      val spec = PBEKeySpec(pin.toCharArray(), salt, rounds, 256)
      try {
        SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
      } finally {
        spec.clearPassword()
      }
    }
  }
}
