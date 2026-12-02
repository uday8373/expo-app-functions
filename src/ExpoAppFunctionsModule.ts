import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

export type InvokeEvent = {
  callId: string;
  functionId: string;
  paramsJson: string;
};

type Events = {
  onInvoke: (event: InvokeEvent) => void;
};

declare class ExpoAppFunctionsNativeModule extends NativeModule<Events> {
  /** True when the device runs Android 16+ (AppFunctions available). */
  isSupported(): boolean;
  /** Tells native code that JS handlers are registered and can receive calls. */
  markJsReady(): void;
  resolveCall(callId: string, resultJson: string): void;
  rejectCall(callId: string, code: string, message: string): void;
  listRegisteredFunctions(): Promise<string[]>;
  selfTest(functionName: string, paramsJson: string): Promise<NativeSelfTestResult>;
}

export type NativeSelfTestResult = {
  ok: boolean;
  functionId?: string;
  elapsedMs?: number;
  result?: string;
  errorType?: string;
  error?: string;
  registered?: string[];
};

/** Null on iOS, web, or when the native module isn't linked (e.g. Expo Go). */
export default requireOptionalNativeModule<ExpoAppFunctionsNativeModule>('ExpoAppFunctions');
