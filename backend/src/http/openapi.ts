import { z } from "zod";
import type { AnyRoute } from "./route.js";

const jsonSchema = (schema: z.ZodType, io: "input" | "output") => z.toJSONSchema(schema, { io, unrepresentable: "any" });
const ACCESS: Record<string, string> = { public: "Public", "signed-in": "Signed in", member: "Any member of the company", platform: "Platform administrator with a second factor" };

/** The contract, generated from the same schemas that check each request. */
export function buildOpenApi(routes: AnyRoute[]): object {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of routes) {
    const parameters: unknown[] = [];
    const add = (where: string, schema?: z.ZodType) => {
      if (!schema) return;
      const s = jsonSchema(schema, "input") as { properties?: Record<string, unknown>; required?: string[] };
      for (const [name, value] of Object.entries(s.properties ?? {})) parameters.push({ name, in: where, required: where === "path" || (s.required ?? []).includes(name), schema: value });
    };
    add("path", r.params);
    add("query", r.query);
    const header = (name: string, required: boolean) => parameters.push({ name, in: "header", required, schema: { type: "string" } });
    if (typeof r.access === "object" || r.access === "member") header("X-Tenant-Id", false);
    if (r.versioned) header("If-Match", true);
    if (r.idempotent) header("Idempotency-Key", true);
    (paths[r.path.replace(/:(\w+)/g, "{$1}")] ??= {})[r.method.toLowerCase()] = {
      summary: r.summary,
      description: typeof r.access === "object" ? `Permission: ${r.access.permission}` : ACCESS[r.access],
      ...(r.access === "public" ? { security: [] } : {}),
      ...(parameters.length ? { parameters } : {}),
      ...(r.body ? { requestBody: { required: true, content: { "application/json": { schema: jsonSchema(r.body, "input") } } } } : {}),
      responses: {
        [r.status ?? 200]: { description: "Success", content: { "application/json": { schema: { type: "object", required: ["data", "correlationId"], properties: { data: jsonSchema(r.response, "output"), meta: { type: "object" }, correlationId: { type: "string" } } } } } },
        default: { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
      },
    };
  }
  return {
    openapi: "3.1.0", info: { title: "Evently API", version: "1" }, servers: [{ url: "/api/v1" }], security: [{ bearer: [] }], paths,
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
      schemas: { Error: { type: "object", required: ["error", "correlationId"], properties: { correlationId: { type: "string" }, error: { type: "object", required: ["code", "message"], properties: { code: { type: "string" }, message: { type: "string" }, details: { type: "array", items: { type: "object" } } } } } } },
    },
  };
}
