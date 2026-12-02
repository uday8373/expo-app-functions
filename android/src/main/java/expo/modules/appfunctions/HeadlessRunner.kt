package expo.modules.appfunctions

import android.content.Context
import android.util.Log
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext

/**
 * Starts React Native (if needed) and runs the headless JS task that dispatches
 * one AppFunction call.
 *
 * We drive HeadlessJsTaskContext directly instead of starting a
 * HeadlessJsTaskService, because Android restricts starting services from the
 * background. We're already inside the system-bound AppFunctionService here.
 *
 * SPIKE: verify cold-start behaviour and timing on Android 16 with the New
 * Architecture (bridgeless). See docs/SPIKE.md.
 */
internal object HeadlessRunner {
  private const val TAG = "ExpoAppFunctions"
  private const val TASK_NAME = "ExpoAppFunctionsTask"

  fun run(context: Context, callId: String, functionId: String, paramsJson: String) {
    UiThreadUtil.runOnUiThread {
      try {
        val app = context as? ReactApplication
          ?: error("Application does not implement ReactApplication")
        val host = app.reactHost ?: error("ReactHost is not available")

        val current = host.currentReactContext
        if (current != null) {
          startTask(current, callId, functionId, paramsJson)
          return@runOnUiThread
        }

        host.addReactInstanceEventListener(object : ReactInstanceEventListener {
          override fun onReactContextInitialized(reactContext: ReactContext) {
            host.removeReactInstanceEventListener(this)
            startTask(reactContext, callId, functionId, paramsJson)
          }
        })
        Log.d(TAG, "Cold-starting React Native for $functionId")
        host.start()
      } catch (e: Throwable) {
        Log.e(TAG, "Could not start headless task for $functionId", e)
        AppFunctionsBridge.reject(callId, "INTERNAL", e.message ?: "Failed to start JS runtime")
      }
    }
  }

  private fun startTask(
    reactContext: ReactContext,
    callId: String,
    functionId: String,
    paramsJson: String,
  ) {
    UiThreadUtil.runOnUiThread {
      val data = Arguments.createMap().apply {
        putString("callId", callId)
        putString("functionId", functionId)
        putString("paramsJson", paramsJson)
      }
      val config = HeadlessJsTaskConfig(
        TASK_NAME,
        data,
        AppFunctionsBridge.defaultTimeoutMs,
        true, // allowed in foreground
      )
      HeadlessJsTaskContext.getInstance(reactContext).startTask(config)
    }
  }
}
