package me.shadykhalifa.littleloop.shareintake

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The app's side of `ShareInbox`: what was shared, asked for once a grown-up is in. */
class ShareIntakeModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ShareIntake")

    OnCreate { ShareInbox.sweep(context) }

    Function("count") { ShareInbox.count() }

    Function("clear") { ShareInbox.clear() }

    AsyncFunction("copy") Coroutine { maxBytes: Double ->
      withContext(Dispatchers.IO) { ShareInbox.copy(context, maxBytes.toLong()) }
    }
  }
}
