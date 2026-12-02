# expo-app-functions

**Let AI agents use your app.** Expose typed actions from your Expo / React Native app to Gemini and other Android AI agents through [Android AppFunctions](https://developer.android.com/ai/appfunctions).

> ⚠️ **Experimental (v0.1).** Needs Android 16+ and Expo SDK 58. APIs may change.

- **Write TypeScript, not Kotlin.** Declare functions with a small schema; the config plugin generates the Kotlin service on prebuild.
- **Fully typed handlers.** Params and results are inferred from the schema and validated at runtime.
- **Works with the app closed.** Agent calls start React Native in the background (headless JS).
- **Built-in self-test.** Call your own functions through Android's real `AppFunctionManager`, with no agent needed.
```ts
// "Hey Gemini, add a note called Buy milk"  →  your JS handler runs
implementAppFunction(createNote, async ({ title, body }) => {
  const note = await db.notes.add(title, body);
  return { id: note.id };
});
```

## What are AppFunctions?

[AppFunctions](https://developer.android.com/ai/appfunctions) is Android's on-device version of MCP. An app exposes functions with typed parameters and descriptions, Android indexes them, and an AI agent picks and calls the right one from a user's request. The agent doesn't need to tap through your UI.

Native Android apps declare these in Kotlin with annotations. React Native apps had no way in. This library fixes that.

## Requirements

| | |
|---|---|
| Expo SDK | 58+ (React Native 0.88: compileSdk 37 and AGP 9.2, which AppFunctions needs) |
| Architecture | New Architecture |
| Device | Android 16+ to expose functions. Your app still runs on older versions (minSdk unchanged) |
| Build | Development build. **Expo Go isn't supported** (custom native code) |

## Install

```sh
npx expo install expo-app-functions
```

Add the plugin to `app.json`:

```json
{
  "expo": {
    "android": { "package": "com.yourcompany.yourapp" },
    "plugins": ["expo-app-functions"]
  }
}
```

## Usage

### 1. Declare functions: `appfunctions.schema.ts`

This file describes *what* agents can do. It's loaded in Node at build time, so **don't import app code here**.

```ts
import { defineAppFunction, t } from 'expo-app-functions/schema';

export const createNote = defineAppFunction({
  id: 'createNote',
  description: "Creates a note in the user's notes app with a title and an optional body.",
  params: {
    title: t.string('Short title of the note'),
    body: t.string('Full text of the note').optional(),
  },
  returns: {
    id: t.string('ID of the created note'),
  },
});

export default [createNote];
```

Descriptions matter: they're what the agent reads to decide when to call your function and how to fill its parameters.

**Field types:** `t.string`, `t.int`, `t.number` (double), `t.boolean`, `t.stringList`. Add `.optional()` to any field.

### 2. Implement handlers: `appfunctions.handlers.ts`

```ts
import { AppFunctionError, implementAppFunction } from 'expo-app-functions';
import { createNote } from './appfunctions.schema';

implementAppFunction(createNote, async ({ title, body }) => {
  if (!title.trim()) throw new AppFunctionError('INVALID_ARGUMENT', 'Title cannot be empty.');
  const note = await db.notes.add(title, body ?? '');
  return { id: note.id };
});
```

Handlers are fully typed from the schema. Inputs and outputs are validated at runtime too.

### 3. Import handlers first in your entry file

Android may start your app **in the background** to serve a call, so handlers must be registered before anything else:

```ts
// index.ts
import './appfunctions.handlers';
import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
```

Using Expo Router? Create an `index.ts` that imports the handlers, then `import 'expo-router/entry'`, and point `"main"` in package.json at it.

### 4. Build and verify

```sh
npx expo prebuild --platform android
npx expo run:android
adb shell cmd app_function list-app-functions --package com.yourcompany.yourapp
```

## How it works

```
appfunctions.schema.ts ──(prebuild codegen)──▶ BaseExpoAppFunctionService.kt
                                                 @AppFunctionDeclaration methods
                                                 @AppFunctionSerializable params
                                                        │ KSP
                                                        ▼
                                     expo_app_functions.xml  ──▶ indexed by Android

Agent call ─▶ ExpoAppFunctionService.createNote(params)
               └▶ AppFunctionsBridge ─┬─ app running → JS event
                                      └─ app closed  → start RN headless → JS task
                                         ▼
                              your handler → result JSON → back to the agent
```

- **Config plugin:** adds KSP + `androidx.appfunctions` to Gradle, declares the service in the manifest, and generates Kotlin from your schema on every prebuild.
- **Bridge:** forwards each call to JS and waits for the result (default timeout 15s, including React Native cold start). JS `AppFunctionError` codes map to `AppFunctionInvalidArgumentException` / `AppFunctionElementNotFoundException`.

## Plugin options

```json
["expo-app-functions", {
  "schema": "./appfunctions.schema.ts",
  "appFunctionsVersion": "1.0.0-rc01",
  "kspVersion": "2.3.13"
}]
```

If Gradle complains about KSP and your Kotlin version, set `kspVersion` to one that matches your project.

## CLI

```sh
npx expo-app-functions print      # dry run: print generated Kotlin
npx expo-app-functions generate   # write Kotlin into android/app (bare workflow)
```

## Testing your handlers

- **In JS:** `testAppFunction('createNote', { title: 'Hi' })` runs validation + the handler without Android. The example app has a small tester screen.
- **On device:** check registration with the `adb` command above.
- **With Gemini:** requires Google's Connected Apps Platform developer preview.

## Status

Working:
- Schema DSL with typed handlers and runtime validation
- Kotlin codegen (tested) and config plugin (verified with `expo prebuild` on SDK 58)

Needs on-device validation (see [docs/SPIKE.md](docs/SPIKE.md)):
- First Gradle build with KSP + AppFunctions compiler
- Background cold start through `HeadlessRunner` and its timing
- How long agents wait for a result

Roadmap:
- Nested objects and enums
- Native self-call tester (via `AppFunctionManager`) in the dev screen
- Bare React Native setup guide, Kotlin DSL Gradle support
- App-level metadata, per-function enable/disable

## Example

`example/` is a notes app exposing `createNote`, `searchNotes` and `countNotes`:

```sh
npm install && npm run build
cd example && npm install && npx expo run:android
```

## License

MIT
