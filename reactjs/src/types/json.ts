import { z } from 'zod';

export type JsonPrimitive = string | number | boolean | null;

export interface JsonObject {
  [key: string]: JsonValue;
}

export type JsonArray = JsonValue[];

export type JsonValue = JsonPrimitive | JsonArray | JsonObject;

/** Checks that a value is JSON, and gives it the JsonValue type */
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValueSchema), z.record(jsonValueSchema)])
);

/** Checks that a value is a JSON object (what every API reply is) */
export const jsonObjectSchema: z.ZodType<JsonObject> = z.record(jsonValueSchema);