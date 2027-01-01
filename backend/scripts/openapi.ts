/** Writes the API contract to openapi.json. */
import { writeFileSync } from "node:fs";
import { allRoutes, type Services } from "../src/app.js";
import { buildOpenApi } from "../src/http/openapi.js";

// Routes only use the services when a request arrives, so describing them needs none.
writeFileSync("openapi.json", `${JSON.stringify(buildOpenApi(allRoutes({ config: {} } as Services)), null, 2)}\n`);
console.log("Wrote openapi.json");
