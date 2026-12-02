#!/usr/bin/env node
import * as fs from 'fs';
import * as path from 'path';

import { DEFAULT_SCHEMA_PATH, generateKotlin, loadSchemas, writeKotlin } from './codegen';

const HELP = `expo-app-functions <command> [options]

Commands:
  generate   Generate the Kotlin AppFunctionService from your schema file
  print      Print the generated Kotlin to stdout (dry run)

Options:
  --schema <path>     Schema file (default: ${DEFAULT_SCHEMA_PATH})
  --package <name>    Android package, e.g. com.example.app (default: read from app.json)
  --android <dir>     Android app module dir for "generate" (default: ./android/app)
`;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function packageFromAppJson(root: string): string | undefined {
  const file = path.join(root, 'app.json');
  if (!fs.existsSync(file)) return undefined;
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  return (json.expo ?? json)?.android?.package;
}

function main() {
  const cmd = process.argv[2];
  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log(HELP);
    return;
  }
  const root = process.cwd();
  const schemas = loadSchemas(root, arg('schema') ?? DEFAULT_SCHEMA_PATH);
  const pkg = arg('package') ?? packageFromAppJson(root);
  if (!pkg) throw new Error('Pass --package or set expo.android.package in app.json');

  if (cmd === 'print') {
    process.stdout.write(generateKotlin(schemas, `${pkg}.appfunctions`));
  } else if (cmd === 'generate') {
    const file = writeKotlin(path.resolve(root, arg('android') ?? 'android/app'), pkg, schemas);
    console.log(`Generated ${schemas.length} function(s) → ${path.relative(root, file)}`);
  } else {
    console.error(`Unknown command "${cmd}"\n\n${HELP}`);
    process.exit(1);
  }
}

try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
