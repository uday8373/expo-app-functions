package expo.modules.appfunctions

import android.content.Context
import androidx.appfunctions.AppFunctionData
import androidx.appfunctions.AppFunctionManager
import androidx.appfunctions.AppFunctionSearchSpec
import androidx.appfunctions.ExecuteAppFunctionRequest
import androidx.appfunctions.ExecuteAppFunctionResponse
import org.json.JSONArray
import org.json.JSONObject

/**
 * Calls this app's own AppFunctions through the real Android system API,
 * the same path an agent uses. An app may always execute functions declared
 * in its own package, so no special permission is needed.
 */
internal object SelfTest {
  suspend fun listFunctions(context: Context): List<String> {
    val manager = AppFunctionManager.getInstance(context) ?: return emptyList()
    return manager
      .searchAppFunctions(AppFunctionSearchSpec(packageNames = setOf(context.packageName)))
      .map { it.id }
  }

  suspend fun execute(context: Context, functionName: String, paramsJson: String): Map<String, Any?> {
    val manager = AppFunctionManager.getInstance(context)
      ?: return mapOf("ok" to false, "error" to "AppFunctionManager unavailable (needs Android 16+)")

    val functions = manager.searchAppFunctions(
      AppFunctionSearchSpec(packageNames = setOf(context.packageName))
    )
    val ids = functions.map { it.id }
    val fn = functions.firstOrNull {
      it.id == functionName || it.id.endsWith("#$functionName") || it.id.endsWith(".$functionName")
    } ?: return mapOf("ok" to false, "error" to "Function \"$functionName\" not registered", "registered" to ids)

    val builder = AppFunctionData.Builder(fn.parameters, fn.components)
    val params = JSONObject(paramsJson)
    for (key in params.keys()) {
      when (val v = params.get(key)) {
        is String -> builder.setString(key, v)
        is Boolean -> builder.setBoolean(key, v)
        is Int -> builder.setInt(key, v)
        is Long -> builder.setInt(key, v.toInt())
        is Number -> builder.setDouble(key, v.toDouble())
        is JSONArray -> builder.setStringList(key, List(v.length()) { i -> v.getString(i) })
        else -> {}
      }
    }

    val startedAt = System.currentTimeMillis()
    val response = manager.executeAppFunction(
      ExecuteAppFunctionRequest(context.packageName, fn.id, builder.build())
    )
    val elapsedMs = System.currentTimeMillis() - startedAt

    return when (response) {
      is ExecuteAppFunctionResponse.Success -> mapOf(
        "ok" to true,
        "functionId" to fn.id,
        "elapsedMs" to elapsedMs,
        "result" to response.returnValue.toString(),
      )
      is ExecuteAppFunctionResponse.Error -> mapOf(
        "ok" to false,
        "functionId" to fn.id,
        "elapsedMs" to elapsedMs,
        "errorType" to response.error.javaClass.simpleName,
        "error" to response.error.message,
      )
    }
  }
}
