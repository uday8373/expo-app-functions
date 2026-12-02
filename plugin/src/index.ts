import {
  AndroidConfig,
  ConfigPlugin,
  createRunOncePlugin,
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withProjectBuildGradle,
} from '@expo/config-plugins';
import * as path from 'path';

import {
  DEFAULT_SCHEMA_PATH,
  SERVICE_NAME,
  XML_FILE_NAME,
  loadSchemas,
  writeKotlin,
} from './codegen';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const pkg = require('../../package.json');

export type AppFunctionsPluginProps = {
  /** Path to the schema file, relative to the project root. Default: ./appfunctions.schema.ts */
  schema?: string;
  /** androidx.appfunctions version. Default: 1.0.0-rc01 */
  appFunctionsVersion?: string;
  /** KSP Gradle plugin version. Must support your Kotlin version. Default: 2.3.13 */
  kspVersion?: string;
};

const DEFAULTS = {
  schema: DEFAULT_SCHEMA_PATH,
  appFunctionsVersion: '1.0.0-rc01',
  kspVersion: '2.3.13',
};

const MARK = '// expo-app-functions';

/** Adds the KSP Gradle plugin to the root build.gradle classpath. */
export function addKspClasspath(contents: string, kspVersion: string): string {
  if (contents.includes('symbol-processing-gradle-plugin')) return contents;
  const line = `    classpath("com.google.devtools.ksp:symbol-processing-gradle-plugin:${kspVersion}") ${MARK}`;
  const match = contents.match(/buildscript\s*\{[\s\S]*?dependencies\s*\{/);
  if (!match || match.index === undefined) {
    throw new Error('[expo-app-functions] Could not find buildscript.dependencies in android/build.gradle');
  }
  const at = match.index + match[0].length;
  return `${contents.slice(0, at)}\n${line}${contents.slice(at)}`;
}

/** Applies KSP and adds AppFunctions dependencies to android/app/build.gradle. */
export function addAppGradleConfig(contents: string, appFunctionsVersion: string): string {
  let out = contents;
  if (!out.includes('com.google.devtools.ksp')) {
    const applyApp = /apply plugin:\s*["']com\.android\.application["']/;
    if (!applyApp.test(out)) {
      throw new Error('[expo-app-functions] Could not find `apply plugin: "com.android.application"` in app/build.gradle');
    }
    out = out.replace(applyApp, (m) => `${m}\napply plugin: "com.google.devtools.ksp" ${MARK}`);
  }
  if (!out.includes('androidx.appfunctions:appfunctions-compiler')) {
    const deps = /\ndependencies\s*\{/;
    if (!deps.test(out)) {
      throw new Error('[expo-app-functions] Could not find dependencies block in app/build.gradle');
    }
    out = out.replace(
      deps,
      (m) =>
        `${m}\n    implementation("androidx.appfunctions:appfunctions:${appFunctionsVersion}") ${MARK}` +
        `\n    ksp("androidx.appfunctions:appfunctions-compiler:${appFunctionsVersion}") ${MARK}`
    );
  }
  return out;
}

const withAppFunctionsGradle: ConfigPlugin<Required<AppFunctionsPluginProps>> = (config, props) => {
  config = withProjectBuildGradle(config, (c) => {
    if (c.modResults.language !== 'groovy') {
      throw new Error('[expo-app-functions] Only Groovy android/build.gradle is supported for now.');
    }
    c.modResults.contents = addKspClasspath(c.modResults.contents, props.kspVersion);
    return c;
  });
  config = withAppBuildGradle(config, (c) => {
    if (c.modResults.language !== 'groovy') {
      throw new Error('[expo-app-functions] Only Groovy android/app/build.gradle is supported for now.');
    }
    c.modResults.contents = addAppGradleConfig(c.modResults.contents, props.appFunctionsVersion);
    return c;
  });
  return config;
};

const withAppFunctionsManifest: ConfigPlugin = (config) =>
  withAndroidManifest(config, (c) => {
    const manifest = c.modResults;
    manifest.manifest.$['xmlns:tools'] ??= 'http://schemas.android.com/tools';
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    const packageName = AndroidConfig.Package.getPackage(c);
    if (!packageName) throw new Error('[expo-app-functions] Set android.package in app.json.');
    const serviceName = `${packageName}.appfunctions.${SERVICE_NAME}`;

    app.service = (app.service ?? []).filter((s) => s.$['android:name'] !== serviceName);
    app.service.push({
      $: {
        'android:name': serviceName,
        'android:permission': 'android.permission.BIND_APP_FUNCTION_SERVICE',
        'android:exported': 'true',
        'tools:targetApi': '36',
      } as any,
      // `property` isn't in the config-plugins manifest types yet.
      ...({
        property: [
          { $: { 'android:name': 'android.app.appfunctions.schema', 'android:value': 'app_functions_schema.xsd' } },
          { $: { 'android:name': 'android.app.appfunctions.v2', 'android:value': `${XML_FILE_NAME}.xml` } },
        ],
      } as any),
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.app.appfunctions.AppFunctionService' } }] }],
    });
    return c;
  });

const withAppFunctionsCode: ConfigPlugin<Required<AppFunctionsPluginProps>> = (config, props) =>
  withDangerousMod(config, [
    'android',
    async (c) => {
      const packageName = AndroidConfig.Package.getPackage(c);
      if (!packageName) throw new Error('[expo-app-functions] Set android.package in app.json.');
      const schemas = loadSchemas(c.modRequest.projectRoot, props.schema);
      const appDir = path.join(c.modRequest.platformProjectRoot, 'app');
      const file = writeKotlin(appDir, packageName, schemas);
      console.log(`[expo-app-functions] Generated ${schemas.length} function(s) → ${path.relative(c.modRequest.projectRoot, file)}`);
      return c;
    },
  ]);

const withAppFunctions: ConfigPlugin<AppFunctionsPluginProps | void> = (config, props) => {
  const resolved = { ...DEFAULTS, ...(props ?? {}) };
  config = withAppFunctionsGradle(config, resolved);
  config = withAppFunctionsManifest(config);
  config = withAppFunctionsCode(config, resolved);
  return config;
};

export default createRunOncePlugin(withAppFunctions, pkg.name, pkg.version);
