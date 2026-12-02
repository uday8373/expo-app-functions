// Structural copies of the schema types in src/schema.ts. Kept separate so the
// plugin build doesn't depend on the React Native source tree.
export type FieldKind = 'string' | 'int' | 'double' | 'boolean' | 'stringList';

export interface FieldDef {
  readonly kind: FieldKind;
  readonly description: string;
  readonly isOptional: boolean;
}

export type Shape = Record<string, FieldDef>;

export interface AppFunctionSchema {
  readonly id: string;
  readonly description: string;
  readonly params: Shape;
  readonly returns: Shape;
  readonly returnsDescription?: string;
}
