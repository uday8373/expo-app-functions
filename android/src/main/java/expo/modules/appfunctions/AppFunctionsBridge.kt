package expo.modules.appfunctions

import android.content.Context
import android.util.Log
import androidx.appfunctions.AppFunctionAppUnknownException
import androidx.appfunctions.AppFunctionElementNotFoundException
import androidx.appfunctions.AppFunctionInvalidArgumentException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

/**
 * Routes AppFunction calls from the generated Kotlin service to JS handlers
 * and waits for the result.
 *
 * - App running with JS ready: emits an `onInvoke` event to the JS runtime.
 * - Otherwise: starts React Native headlessly and runs the headless JS task.
 */
object AppFunctionsBridge {
  private const val TAG = "ExpoAppFunctions"

  /** Default time to wait for a JS handler, including a React Native cold start. */
  @JvmStatic
  var defaultTimeoutMs: Long = 15_000L

  private val pending = ConcurrentHashMap<String, CompletableDeferred<String>>()

  @Volatile private var module: ExpoAppFunctionsModule? = null
  @Volatile private var jsReady = false

  internal fun attachModule(m: ExpoAppFunctionsModule) {
    module = m
  }

  internal fun detachModule(m: ExpoAppFunctionsModule) {
    if (module === m) {
      module = null
      jsReady = false
    }
  }

  internal fun markJsReady() {
    jsReady = true
  }

  internal fun resolve(callId: String, resultJson: String) {
    pending[callId]?.complete(resultJson)
      ?: Log.w(TAG, "resolveCall for unknown or expired call $callId")
  }

  internal fun reject(callId: String, code: String, message: String) {
    pending[callId]?.completeExceptionally(JsHandlerException(code, message))
      ?: Log.w(TAG, "rejectCall for unknown or expired call $callId")
  }

  /**
   * Called by generated AppFunction code. Sends [params] to the JS handler for
   * [functionId] and returns its JSON result. Throws AppFunction exceptions the
   * agent can understand.
   */
  @JvmStatic
  suspend fun invoke(
    context: Context,
    functionId: String,
    params: JSONObject,
    timeoutMs: Long = defaultTimeoutMs,
  ): JSONObject {
    val callId = UUID.randomUUID().toString()
    val deferred = CompletableDeferred<String>()
    pending[callId] = deferred
    val startedAt = System.currentTimeMillis()
    try {
      val m = module
      if (m != null && jsReady) {
        m.emitInvoke(callId, functionId, params.toString())
      } else {
        HeadlessRunner.run(context.applicationContext, callId, functionId, params.toString())
      }
      val raw = withTimeout(timeoutMs) { deferred.await() }
      Log.d(TAG, "$functionId finished in ${System.currentTimeMillis() - startedAt}ms")
      return JSONObject(raw)
    } catch (e: TimeoutCancellationException) {
      throw AppFunctionAppUnknownException("$functionId timed out after ${timeoutMs}ms")
    } catch (e: JsHandlerException) {
      throw when (e.code) {
        "INVALID_ARGUMENT" -> AppFunctionInvalidArgumentException(e.message)
        "NOT_FOUND" -> AppFunctionElementNotFoundException(e.message)
        else -> AppFunctionAppUnknownException(e.message)
      }
    } finally {
      pending.remove(callId)
    }
  }

  internal class JsHandlerException(val code: String, message: String) : Exception(message)
}
