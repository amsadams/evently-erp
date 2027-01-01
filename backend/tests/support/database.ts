import { randomUUID } from "node:crypto";
import { inject } from "vitest";
import { copyDatabase } from "../../scripts/lib/postgres.js";

export const freshDatabase = () => copyDatabase(inject("superuserUrl"), inject("template"), `test_${randomUUID().replaceAll("-", "").slice(0, 16)}`);
