import { AppRegistry, Platform } from 'react-native';

import NativeModule, { InvokeEvent, NativeSelfTestResult } from './ExpoAppFunctionsModule';

export type { NativeSelfTestResult };
import { AppFunctionSchema, Infer, Shape, checkShape } from './schema';

export * from './schema';

/** Name of the headless JS task native code starts when the app isn't running. */
export const HEADLESS_TASK_NAME = 'ExpoAppFunctionsTask';

export type AppFunctionErrorCode = 'INVALID_ARGUMENT' | 'NOT_FOUND' | 'INTERNAL';

/**
 * Throw this from a handler to tell the agent why a call failed.
 * INVALID_ARGUMENT and NOT_FOUND map to the matching Android AppFunction exceptions.
 */
export class AppFunctionError extends Error {
  constructor(public readonly code: AppFunctionErrorCode, message: string) {
    super(message);
    this.name = 'AppFunctionError';
  }
}

type AnyHandler = (params: any) => Promise<any> | any;
const registry = new Map<string, { schema: AppFunctionSchema; handler: AnyHandler }>();

/**
 * Registers the JS implementation of an AppFunction.
 *
 * Call this at module top level in a file your app entry imports BEFORE
 * registering the root component, so handlers exist when Android starts the
 * app in the background to serve an agent call.
 */
export function implementAppFunction<P extends Shape, R extends Shape>(
  schema: AppFunctionSchema<P, R>,
  handler: (params: Infer<P>) => Promise<Infer<R>> | Infer<R>
): void {
  if (registry.has(schema.id)) {
    console.warn(`[expo-app-functions] Handler for "${schema.id}" registered twice; keeping the latest.`);
  }
  registry.set(schema.id, { schema, handler });
  scheduleReady();
}

/**
 * Runs a registered function in JS with full validation, without going through
 * Android. Use it in tests or a dev screen to check handlers.
 */
export async function testAppFunction(functionId: string, params: unknown): Promise<unknown> {
  return run(functionId, params);
}

/** Whether this device can expose AppFunctions (Android 16+ with the module linked). */
export function isAppFunctionsSupported(): boolean {
  return Platform.OS === 'android' && !!NativeModule && NativeModule.isSupported();
}

/**
 * Lists the AppFunction IDs Android has registered for this app.
 * Uses the real system index, so it confirms the build and manifest are right.
 */
export async function listRegisteredFunctions(): Promise<string[]> {
  if (!NativeModule) return [];
  return NativeModule.listRegisteredFunctions();
}

/**
 * Calls one of this app's functions through Android's AppFunctionManager,
 * the same path an AI agent uses (system → generated Kotlin → bridge → your JS).
 */
export async function runNativeSelfTest(
  functionName: string,
  params: Record<string, unknown> = {}
): Promise<NativeSelfTestResult> {
  if (!NativeModule) return { ok: false, error: 'Native module not available' };
  return NativeModule.selfTest(functionName, JSON.stringify(params));
}

async function run(functionId: string, params: unknown): Promise<unknown> {
  const entry = registry.get(functionId);
  if (!entry) {
    throw new AppFunctionError('NOT_FOUND', `No handler registered for "${functionId}"`);
  }
  const paramError = checkShape(entry.schema.params, params, 'params');
  if (paramError) throw new AppFunctionError('INVALID_ARGUMENT', paramError);

  const result = (await entry.handler(params)) ?? {};
  const resultError = checkShape(entry.schema.returns, result, 'result');
  if (resultError) {
    throw new AppFunctionError('INTERNAL', `Handler "${functionId}" returned invalid data: ${resultError}`);
  }
  return result;
}

async function dispatch(event: InvokeEvent): Promise<void> {
  if (!NativeModule) return;
  try {
    const params = JSON.parse(event.paramsJson);
    const result = await run(event.functionId, params);
    NativeModule.resolveCall(event.callId, JSON.stringify(result));
  } catch (e) {
    const code: AppFunctionErrorCode = e instanceof AppFunctionError ? e.code : 'INTERNAL';
    const message = e instanceof Error ? e.message : String(e);
    NativeModule.rejectCall(event.callId, code, message);
  }
}

let readyScheduled = false;
function scheduleReady() {
  if (readyScheduled || !NativeModule) return;
  readyScheduled = true;
  // Wait a tick so every implementAppFunction() in the same module runs first.
  setTimeout(() => NativeModule?.markJsReady(), 0);
}

if (Platform.OS === 'android' && NativeModule) {
  // Foreground path: the app is running and native emits an event.
  NativeModule.addListener('onInvoke', (event) => {
    void dispatch(event);
  });
  // Background path: native starts a headless JS task with the same payload.
  AppRegistry.registerHeadlessTask(HEADLESS_TASK_NAME, () => async (data: InvokeEvent) => {
    await dispatch(data);
  });
}
