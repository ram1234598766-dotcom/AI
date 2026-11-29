import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// The Workers Vitest integration provides isolated local D1 storage.
// Applying the tracked migrations here ensures the tests use the real schema.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
