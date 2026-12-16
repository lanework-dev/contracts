// The mobile protocol's shape builder. One definition gives the run-time
// checker, the JSON Schema and the TypeScript type check, so the three cannot
// disagree (BE-05). Same spirit as `tools/schema.ts`, but with nesting, unions
// and strict objects, which the frames need.
//
// NOTE: Every object is strict: an unknown key is refused, a string has a cap,
// an enum is checked. A shape that accepted "anything else" is how a phone
// would smuggle a `mode` or a `rule` into a permission answer.

type Scalar = string | number | boolean | null;

/** The data a shape is built from. Plain JSON, so a script can read it. */
export type ShapeNode =
  | {
      kind: "string";
      min: number;
      max: number;
      values?: readonly string[];
      pattern?: string;
    }
  | { kind: "int"; min: number; max: number }
  | { kind: "boolean" }
  | { kind: "const"; value: Scalar }
  | { kind: "nullable"; inner: ShapeNode }
  | {
      kind: "object";
      fields: Record<string, ShapeNode>;
      optional: string[];
    }
  | { kind: "list"; item: ShapeNode; min: number; max: number }
  | { kind: "record"; value: ShapeNode; keyMax: number; max: number }
  | { kind: "union"; key: string; variants: Record<string, ShapeNode> }
  | { kind: "alt"; variants: ShapeNode[] }
  | { kind: "json" };

/** A shape whose checker accepts values of type `T`. `_t` is never set. */
export interface Shape<T> {
  readonly node: ShapeNode;
  readonly _t?: T;
}

/** A field that may be absent. */
export interface OptionalShape<T> extends Shape<T> {
  readonly optional: true;
}

// biome-ignore lint/suspicious/noExplicitAny: a field list holds shapes of every type
type AnyShape = Shape<any>;
type Fields = Record<string, AnyShape>;
type Of<S> = S extends Shape<infer T> ? T : never;
type OptionalKeys<F extends Fields> = {
  [K in keyof F]: F[K] extends OptionalShape<unknown> ? K : never;
}[keyof F];
type Flat<T> = { [K in keyof T]: T[K] };
/** The object type a field list describes. */
export type ObjectOf<F extends Fields> = Flat<
  { [K in Exclude<keyof F, OptionalKeys<F>>]: Of<F[K]> } & {
    [K in OptionalKeys<F>]?: Of<F[K]>;
  }
>;

export function str(
  max: number,
  opts: { min?: number; pattern?: RegExp } = {},
): Shape<string> {
  return {
    node: {
      kind: "string",
      min: opts.min ?? 0,
      max,
      ...(opts.pattern ? { pattern: opts.pattern.source } : {}),
    },
  };
}

/** One of a closed set of strings. */
export function oneOf<const V extends readonly string[]>(
  values: V,
): Shape<V[number]> {
  return {
    node: {
      kind: "string",
      min: 1,
      max: Math.max(...values.map((v) => v.length)),
      values,
    },
  };
}

export function int(min: number, max: number): Shape<number> {
  return { node: { kind: "int", min, max } };
}

export function bool(): Shape<boolean> {
  return { node: { kind: "boolean" } };
}

export function lit<const V extends Scalar>(value: V): Shape<V> {
  return { node: { kind: "const", value } };
}

export function nullable<T>(inner: Shape<T>): Shape<T | null> {
  return { node: { kind: "nullable", inner: inner.node } };
}

export function opt<T>(inner: Shape<T>): OptionalShape<T> {
  return { node: inner.node, optional: true };
}

export function list<T>(item: Shape<T>, max: number, min = 0): Shape<T[]> {
  return { node: { kind: "list", item: item.node, min, max } };
}

/** An object with string keys, a cap on how many and on each key's length. */
export function record<T>(
  value: Shape<T>,
  max: number,
  keyMax: number,
): Shape<Record<string, T>> {
  return { node: { kind: "record", value: value.node, keyMax, max } };
}

export function obj<F extends Fields>(fields: F): Shape<ObjectOf<F>> {
  const nodes: Record<string, ShapeNode> = {};
  const optional: string[] = [];
  for (const [name, field] of Object.entries(fields)) {
    nodes[name] = field.node;
    if ((field as { optional?: true }).optional) optional.push(name);
  }
  return { node: { kind: "object", fields: nodes, optional } };
}

/**
 * Objects told apart by a string key. Each variant is a full object shape
 * that holds the key as a `lit`.
 */
export function union<V extends Record<string, AnyShape>>(
  key: string,
  variants: V,
): Shape<Of<V[keyof V]>> {
  const nodes: Record<string, ShapeNode> = {};
  for (const [name, variant] of Object.entries(variants))
    nodes[name] = variant.node;
  return { node: { kind: "union", key, variants: nodes } };
}

/** The first variant that fits. Prefer {@link union} when a key tells them apart. */
export function alt<const V extends readonly AnyShape[]>(
  ...variants: V
): Shape<Of<V[number]>> {
  return { node: { kind: "alt", variants: variants.map((v) => v.node) } };
}

/**
 * Any JSON object. The frame carries `params`, `result` and `data` this way;
 * the method's own shape checks what is inside.
 */
export function json(): Shape<Record<string, unknown>> {
  return { node: { kind: "json" } };
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Length in Unicode code points, which is what JSON Schema's `maxLength` counts. */
function chars(text: string): number {
  let count = 0;
  for (const _ of text) count++;
  return count;
}

function problemsOf(node: ShapeNode, value: unknown, at: string): string[] {
  switch (node.kind) {
    case "string": {
      if (typeof value !== "string") return [`${at}: not a string`];
      // NOTE: `.length` is an upper bound on the count, so a short string
      // skips the walk.
      const n = value.length > node.max ? chars(value) : value.length;
      if (n > node.max) return [`${at}: longer than ${node.max}`];
      if (value.length < node.min) return [`${at}: shorter than ${node.min}`];
      if (node.values && !node.values.includes(value))
        return [`${at}: not one of ${node.values.join(", ")}`];
      if (node.pattern && !new RegExp(node.pattern).test(value))
        return [`${at}: does not match ${node.pattern}`];
      return [];
    }
    case "int":
      if (typeof value !== "number" || !Number.isSafeInteger(value))
        return [`${at}: not an integer`];
      if (value < node.min || value > node.max)
        return [`${at}: outside ${node.min} to ${node.max}`];
      return [];
    case "boolean":
      return typeof value === "boolean" ? [] : [`${at}: not a boolean`];
    case "const":
      return value === node.value ? [] : [`${at}: not ${String(node.value)}`];
    case "nullable":
      return value === null ? [] : problemsOf(node.inner, value, at);
    case "list": {
      if (!Array.isArray(value)) return [`${at}: not a list`];
      if (value.length > node.max) return [`${at}: more than ${node.max}`];
      if (value.length < node.min) return [`${at}: fewer than ${node.min}`];
      return value.flatMap((item, i) =>
        problemsOf(node.item, item, `${at}[${i}]`),
      );
    }
    case "record": {
      if (!isPlain(value)) return [`${at}: not an object`];
      const keys = Object.keys(value);
      if (keys.length > node.max) return [`${at}: more than ${node.max} keys`];
      return keys.flatMap((key) => [
        ...(chars(key) > node.keyMax || key === ""
          ? [`${at}: a key is empty or longer than ${node.keyMax}`]
          : []),
        ...problemsOf(node.value, value[key], `${at}.${key}`),
      ]);
    }
    case "object": {
      if (!isPlain(value)) return [`${at}: not an object`];
      const out: string[] = [];
      for (const key of Object.keys(value))
        if (!(key in node.fields) || !Object.hasOwn(node.fields, key))
          out.push(`${at}.${key}: not allowed`);
      for (const [key, field] of Object.entries(node.fields)) {
        if (!Object.hasOwn(value, key)) {
          if (!node.optional.includes(key)) out.push(`${at}.${key}: missing`);
          continue;
        }
        out.push(...problemsOf(field, value[key], `${at}.${key}`));
      }
      return out;
    }
    case "union": {
      if (!isPlain(value)) return [`${at}: not an object`];
      const tag = value[node.key];
      const variant =
        typeof tag === "string" && Object.hasOwn(node.variants, tag)
          ? node.variants[tag]
          : undefined;
      if (!variant)
        return [
          `${at}.${node.key}: not one of ${Object.keys(node.variants).join(", ")}`,
        ];
      return problemsOf(variant, value, at);
    }
    case "alt": {
      let best: string[] | null = null;
      for (const variant of node.variants) {
        const found = problemsOf(variant, value, at);
        if (found.length === 0) return [];
        if (!best || found.length < best.length) best = found;
      }
      return best ?? [`${at}: no variant`];
    }
    case "json":
      return isPlain(value) ? [] : [`${at}: not an object`];
  }
}

/** What is wrong with `value`, one line each; empty when it fits. */
export function problems(shape: AnyShape, value: unknown): string[] {
  return problemsOf(shape.node, value, "$");
}

/** The type guard for a shape. */
export function guard<T>(shape: Shape<T>): (value: unknown) => value is T {
  return (value: unknown): value is T =>
    problemsOf(shape.node, value, "$").length === 0;
}

/** A JSON Schema object, as the export script writes it. */
export type MobileJsonSchema = Record<string, unknown>;

function schemaOf(node: ShapeNode): MobileJsonSchema {
  switch (node.kind) {
    case "string":
      return {
        type: "string",
        ...(node.values ? { enum: [...node.values] } : {}),
        ...(node.min > 0 ? { minLength: node.min } : {}),
        maxLength: node.max,
        ...(node.pattern ? { pattern: node.pattern } : {}),
      };
    case "int":
      return { type: "integer", minimum: node.min, maximum: node.max };
    case "boolean":
      return { type: "boolean" };
    case "const":
      return { const: node.value };
    case "nullable":
      return { anyOf: [schemaOf(node.inner), { type: "null" }] };
    case "list":
      return {
        type: "array",
        items: schemaOf(node.item),
        ...(node.min > 0 ? { minItems: node.min } : {}),
        maxItems: node.max,
      };
    case "record":
      return {
        type: "object",
        propertyNames: { minLength: 1, maxLength: node.keyMax },
        additionalProperties: schemaOf(node.value),
        maxProperties: node.max,
      };
    case "object": {
      const properties: Record<string, MobileJsonSchema> = {};
      for (const [name, field] of Object.entries(node.fields))
        properties[name] = schemaOf(field);
      const required = Object.keys(node.fields).filter(
        (name) => !node.optional.includes(name),
      );
      return {
        type: "object",
        properties,
        ...(required.length ? { required } : {}),
        additionalProperties: false,
      };
    }
    case "union":
      return { oneOf: Object.values(node.variants).map(schemaOf) };
    case "alt":
      return { oneOf: node.variants.map(schemaOf) };
    case "json":
      return { type: "object" };
  }
}

/** The JSON Schema (2020-12) of a shape, titled with its type's name. */
export function jsonSchemaOf(shape: AnyShape, title: string): MobileJsonSchema {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title,
    ...schemaOf(shape.node),
  };
}
