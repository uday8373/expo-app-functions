import * as fs from 'fs';
import * as path from 'path';

import type { AppFunctionSchema, FieldDef, FieldKind, Shape } from './types';

export const SERVICE_NAME = 'ExpoAppFunctionService';
export const BASE_SERVICE_NAME = 'BaseExpoAppFunctionService';
export const XML_FILE_NAME = 'expo_app_functions';
export const DEFAULT_SCHEMA_PATH = './appfunctions.schema.ts';

/** Loads the schema file (TS or JS) in Node and returns its default export. */
export function loadSchemas(projectRoot: string, schemaPath = DEFAULT_SCHEMA_PATH): AppFunctionSchema[] {
  const file = path.resolve(projectRoot, schemaPath);
  if (!fs.existsSync(file)) {
    throw new Error(`[expo-app-functions] Schema file not found: ${file}`);
  }
  // jiti lets us import TypeScript without a build step.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createJiti } = require('jiti') as typeof import('jiti');
  const jiti = createJiti(file, { moduleCache: false });
  const mod = jiti(file) as { default?: unknown };
  const schemas = (mod && 'default' in mod ? mod.default : mod) as unknown;
  if (!Array.isArray(schemas)) {
    throw new Error(
      `[expo-app-functions] ${schemaPath} must "export default [ ... ]" an array of defineAppFunction() results.`
    );
  }
  assertUniqueIds(schemas as AppFunctionSchema[]);
  return schemas as AppFunctionSchema[];
}

function assertUniqueIds(schemas: AppFunctionSchema[]) {
  const seen = new Set<string>();
  for (const s of schemas) {
    if (!s || typeof s.id !== 'string') {
      throw new Error('[expo-app-functions] Every schema entry must come from defineAppFunction().');
    }
    if (seen.has(s.id)) throw new Error(`[expo-app-functions] Duplicate function id "${s.id}".`);
    seen.add(s.id);
  }
}

const KOTLIN_TYPES: Record<FieldKind, string> = {
  string: 'String',
  int: 'Int',
  double: 'Double',
  boolean: 'Boolean',
  stringList: 'List<String>',
};

function pascal(id: string) {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function kdocText(text: string) {
  return text.replace(/\*\//g, '*\\/').replace(/\r?\n/g, ' ');
}

function kotlinType(def: FieldDef) {
  const base = KOTLIN_TYPES[def.kind];
  return def.isOptional ? `${base}?` : base;
}

function dataClass(name: string, shape: Shape, indent = '') {
  const fields = Object.entries(shape)
    .map(([key, def]) => {
      const dflt = def.isOptional ? ' = null' : '';
      return `${indent}  /** ${kdocText(def.description)} */\n${indent}  val ${key}: ${kotlinType(def)}${dflt},`;
    })
    .join('\n');
  return `@AppFunctionSerializable(isDescribedByKDoc = true)\ndata class ${name}(\n${fields}\n)`;
}

function toJsonLines(shape: Shape, source: string) {
  return Object.entries(shape).map(([key, def]) => {
    const value = def.kind === 'stringList' ? `JSONArray(${source}.${key})` : `${source}.${key}`;
    if (def.isOptional) {
      const inner = def.kind === 'stringList' ? `JSONArray(it)` : 'it';
      return `      ${source}.${key}?.let { put("${key}", ${inner}) }`;
    }
    return `      put("${key}", ${value})`;
  });
}

function fromJsonExpr(key: string, def: FieldDef) {
  const getter: Record<FieldKind, string> = {
    string: `json.getString("${key}")`,
    int: `json.getInt("${key}")`,
    double: `json.getDouble("${key}")`,
    boolean: `json.getBoolean("${key}")`,
    stringList: `json.getJSONArray("${key}").let { a -> List(a.length()) { i -> a.getString(i) } }`,
  };
  const expr = getter[def.kind];
  return def.isOptional ? `if (json.isNull("${key}")) null else ${expr}` : expr;
}

/** Generates the Kotlin AppFunctionService source for all schemas. */
export function generateKotlin(schemas: AppFunctionSchema[], packageName: string): string {
  const classes: string[] = [];
  const methods: string[] = [];

  for (const s of schemas) {
    const hasParams = Object.keys(s.params).length > 0;
    const hasReturns = Object.keys(s.returns).length > 0;
    const paramsClass = `${pascal(s.id)}Params`;
    const resultClass = `${pascal(s.id)}Result`;

    if (hasParams) classes.push(dataClass(paramsClass, s.params));
    if (hasReturns) classes.push(dataClass(resultClass, s.returns));

    const kdoc = [`  /**`, `   * ${kdocText(s.description)}`];
    if (hasParams) kdoc.push(`   *`, `   * @param params The input for this action.`);
    if (hasReturns) kdoc.push(`   * @return ${kdocText(s.returnsDescription ?? 'The result of this action.')}`);
    kdoc.push(`   */`);

    const signature = hasParams ? `params: ${paramsClass}` : '';
    const returnType = hasReturns ? resultClass : 'Unit';
    const jsonBody = hasParams
      ? `JSONObject().apply {\n${toJsonLines(s.params, 'params').join('\n')}\n    }`
      : 'JSONObject()';

    const resultLines = hasReturns
      ? [
          `    return ${resultClass}(`,
          ...Object.entries(s.returns).map(([key, def]) => `      ${key} = ${fromJsonExpr(key, def)},`),
          `    )`,
        ]
      : [`    json.length() // result ignored`];

    methods.push(
      [
        ...kdoc,
        `  @AppFunctionDeclaration(isDescribedByKDoc = true)`,
        `  suspend fun ${s.id}(${signature}): ${returnType} {`,
        `    val json = AppFunctionsBridge.invoke(applicationContext, "${s.id}", ${jsonBody.replace(/\n/g, '\n  ')})`,
        ...resultLines,
        `  }`,
      ].join('\n')
    );
  }

  return `// AUTO-GENERATED by expo-app-functions. Do not edit.
// Source: appfunctions.schema.ts. Re-run \`npx expo prebuild\` or \`npx expo-app-functions generate\`.
@file:Suppress("unused", "RedundantVisibilityModifier")

package ${packageName}

import androidx.annotation.RequiresApi
import androidx.appfunctions.AppFunctionDeclaration
import androidx.appfunctions.AppFunctionSerializable
import androidx.appfunctions.AppFunctionService
import androidx.appfunctions.AppFunctionServiceEntryPoint
import expo.modules.appfunctions.AppFunctionsBridge
import org.json.JSONArray
import org.json.JSONObject

${classes.join('\n\n')}

@RequiresApi(36)
@AppFunctionServiceEntryPoint(
  serviceName = "${SERVICE_NAME}",
  appFunctionXmlFileName = "${XML_FILE_NAME}",
)
abstract class ${BASE_SERVICE_NAME} : AppFunctionService() {
${methods.join('\n\n')}
}
`;
}

/** Writes the generated Kotlin file into an Android app module. */
export function writeKotlin(androidAppDir: string, packageName: string, schemas: AppFunctionSchema[]): string {
  const subPackage = `${packageName}.appfunctions`;
  const dir = path.join(androidAppDir, 'src', 'main', 'java', ...subPackage.split('.'));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${BASE_SERVICE_NAME}.kt`);
  fs.writeFileSync(file, generateKotlin(schemas, subPackage));
  return file;
}
