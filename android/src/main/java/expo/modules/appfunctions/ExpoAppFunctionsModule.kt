package expo.modules.appfunctions

import android.os.Build
import android.os.Bundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoAppFunctionsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ExpoAppFunctions")

    Events("onInvoke")

    OnCreate {
      AppFunctionsBridge.attachModule(this@ExpoAppFunctionsModule)
    }

    OnDestroy {
      AppFunctionsBridge.detachModule(this@ExpoAppFunctionsModule)
    }

    Function("isSupported") {
      Build.VERSION.SDK_INT >= 36
    }

    Function("markJsReady") {
      AppFunctionsBridge.markJsReady()
    }

    Function("resolveCall") { callId: String, resultJson: String ->
      AppFunctionsBridge.resolve(callId, resultJson)
    }

    Function("rejectCall") { callId: String, code: String, message: String ->
      AppFunctionsBridge.reject(callId, code, message)
    }
  }

  internal fun emitInvoke(callId: String, functionId: String, paramsJson: String) {
    sendEvent(
      "onInvoke",
      Bundle().apply {
        putString("callId", callId)
        putString("functionId", functionId)
        putString("paramsJson", paramsJson)
      }
    )
  }
}
