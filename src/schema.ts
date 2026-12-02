/**
 * Schema DSL for declaring AppFunctions.
 *
 * This file must stay free of React Native imports: the config plugin and CLI
 * load schema files in plain Node at build time to generate Kotlin.
 */

export type FieldKind = 'string' | 'int' | 'double' | 'boolean' | 'stringList';

export interface FieldDef<T = unknown, Opt extends boolean = boolean> {
  readonly kind: FieldKind;
  readonly description: string;
  readonly isOptional: Opt;
  /** Phantom type carrier. Never set at runtime. */
  readonly _type?: T;
  /** Marks this field as optional (nullable, defaults to null on Android). */
  optional(): FieldDef<T, true>;
}

export type Shape = Record<string, FieldDef<any, boolean>>;

type RequiredKeys<S extends Shape> = {
  [K in keyof S]: S[K] extends FieldDef<any, true> ? never : K;
}[keyof S];
type OptionalKeys<S extends Shape> = {
  [K in keyof S]: S[K] extends FieldDef<any, true> ? K : never;
}[keyof S];
type FieldType<F> = F extends FieldDef<infer T, boolean> ? T : never;

/** The TypeScript type of an object described by a Shape. */
export type Infer<S extends Shape> = {
  [K in RequiredKeys<S>]: FieldType<S[K]>;
} & {
  [K in OptionalKeys<S>]?: FieldType<S[K]> | null;
};

function field<T>(kind: FieldKind) {
  return (description: string): FieldDef<T, false> => {
    if (!description || !description.trim()) {
      throw new Error(
        `[expo-app-functions] Every field needs a description: agents read it to fill the value.`
      );
    }
    const make = <O extends boolean>(isOptional: O): FieldDef<T, O> => ({
      kind,
      description: description.trim(),
      isOptional,
      optional: () => make(true),
    });
    return make(false);
  };
}

/** Field builders. Each takes the description agents will see. */
export const t = {
  string: field<string>('string'),
  int: field<number>('int'),
  number: field<number>('double'),
  boolean: field<boolean>('boolean'),
  stringList: field<string[]>('stringList'),
};

export interface AppFunctionSchema<P extends Shape = Shape, R extends Shape = Shape> {
  /** camelCase identifier; becomes the Kotlin function name. */
  readonly id: string;
  /** What the function does, written for an AI agent. Becomes the KDoc summary. */
  readonly description: string;
  readonly params: P;
  readonly returns: R;
  /** Optional description of the return value (KDoc @return). */
  readonly returnsDescription?: string;
}

const ID_PATTERN = /^[a-z][a-zA-Z0-9]*$/;
const KOTLIN_KEYWORDS = new Set([
  'as', 'break', 'class', 'continue', 'do', 'else', 'false', 'for', 'fun', 'if', 'in',
  'interface', 'is', 'null', 'object', 'package', 'return', 'super', 'this', 'throw',
  'true', 'try', 'typealias', 'typeof', 'val', 'var', 'when', 'while',
]);

export function validateIdentifier(name: string, what: string): void {
  if (!ID_PATTERN.test(name)) {
    throw new Error(`[expo-app-functions] ${what} "${name}" must be camelCase (letters and digits, starting lowercase).`);
  }
  if (KOTLIN_KEYWORDS.has(name)) {
    throw new Error(`[expo-app-functions] ${what} "${name}" is a Kotlin keyword. Pick another name.`);
  }
}

/** Declares one AppFunction. Use it in your appfunctions.schema.ts file. */
export function defineAppFunction<P extends Shape = {}, R extends Shape = {}>(schema: {
  id: string;
  description: string;
  params?: P;
  returns?: R;
  returnsDescription?: string;
}): AppFunctionSchema<P, R> {
  validateIdentifier(schema.id, 'Function id');
  if (!schema.description || !schema.description.trim()) {
    throw new Error(`[expo-app-functions] Function "${schema.id}" needs a description.`);
  }
  const params = (schema.params ?? {}) as P;
  const returns = (schema.returns ?? {}) as R;
  for (const key of Object.keys(params)) validateIdentifier(key, `Param "${schema.id}.${key}"`);
  for (const key of Object.keys(returns)) validateIdentifier(key, `Return field "${schema.id}.${key}"`);
  return {
    id: schema.id,
    description: schema.description.trim(),
    params,
    returns,
    returnsDescription: schema.returnsDescription?.trim(),
  };
}

/** Checks a value against a shape. Returns an error message, or null when valid. */
export function checkShape(shape: Shape, value: unknown, label: string): string | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return `${label} must be an object`;
  }
  const obj = value as Record<string, unknown>;
  for (const [key, def] of Object.entries(shape)) {
    const v = obj[key];
    if (v === undefined || v === null) {
      if (!def.isOptional) return `${label}.${key} is required`;
      continue;
    }
    const ok =
      (def.kind === 'string' && typeof v === 'string') ||
      (def.kind === 'int' && typeof v === 'number' && Number.isInteger(v)) ||
      (def.kind === 'double' && typeof v === 'number' && Number.isFinite(v)) ||
      (def.kind === 'boolean' && typeof v === 'boolean') ||
      (def.kind === 'stringList' && Array.isArray(v) && v.every((x) => typeof x === 'string'));
    if (!ok) return `${label}.${key} must be of type ${def.kind}`;
  }
  return null;
}
