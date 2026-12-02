# Spike: validate on a real device

The codegen and config plugin are tested. These are the open questions only a
real Android 16 device (or emulator) can answer. Do them in order. If step 3
fails, the architecture needs rethinking before anything else.

## 0. Setup

- Android 16+ emulator or device (API 36+)
- Android Studio with SDK 37 installed

```sh
npm install && npm run build
cd example && npm install
npx expo prebuild --platform android --clean
npx expo run:android
```

## 1. Does it build?

Watch for:
- **KSP version mismatch** with Kotlin 2.2.0 → try another `kspVersion` in the plugin options.
- **Annotation processing errors** in `BaseExpoAppFunctionService.kt` → check that the generated types are supported (String, Int, Double, Boolean, List<String>, nullable variants).
- Generated XML: `android/app/build/**/assets/expo_app_functions.xml` should exist.

## 2. Are functions registered?

```sh
adb shell cmd app_function list-app-functions --package com.erexsoftwares.appfunctionsnotes
```

Expect `createNote`, `searchNotes`, `countNotes` with their descriptions.

## 3. Does a call reach JS? (most important)

Calling another app's functions needs the system-only `EXECUTE_APP_FUNCTIONS`
permission, so test from inside the app itself (allowed for your own package).
Add a temporary native test, or check the `adb shell cmd app_function` help
for an execute command:

```sh
adb shell cmd app_function help
```

Test both paths and record timings (`adb logcat -s ExpoAppFunctions`):

| Case | Expected | Measured |
|---|---|---|
| App in foreground | event path, < 200 ms | |
| App in background (recent) | event path, < 300 ms | |
| App force-stopped (cold start) | headless path, ? | |

## 4. Error mapping

- `createNote` with empty title → `AppFunctionInvalidArgumentException`
- Unknown function id in JS → `AppFunctionElementNotFoundException`
- Handler that sleeps 20s → timeout → `AppFunctionAppUnknownException`

## 5. Decide

- Cold start under ~3s: ship as is.
- Slower: add an option to keep simple functions native-only, and document
  warming strategies.
