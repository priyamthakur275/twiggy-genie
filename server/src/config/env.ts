import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present (do not override already-set environment variables)
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .default("postgresql://priyam@localhost:5432/twiggy_genie"),
  // Unpooled direct connection string for migrations & seeding (required on Neon
  // because pg_advisory_lock belongs to a single DB connection).
  DIRECT_DATABASE_URL: z.string().optional().default(""),
  TEST_DATABASE_URL: z
    .string()
    .optional()
    .default("postgresql://priyam@localhost:5432/twiggy_genie_test"),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5173,http://localhost:3001"),
  MCP_ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:5173,http://localhost:3001,http://localhost:6274"),
  AI_PROVIDER: z.enum(["google", "anthropic", "openai"]).default("google"),
  AI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  // Google only. Used in this order when AI_MODEL is busy or out of quota. Commas between models, empty turns it off.
  AI_BACKUP_MODEL: z.string().optional().default(""),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional().default(""),
  ANTHROPIC_API_KEY: z.string().optional().default(""),
  OPENAI_API_KEY: z.string().optional().default(""),
  ETA_ROAD_FACTOR: z.coerce.number().positive().default(1.25),
  ETA_AVG_SPEED_KMPH: z.coerce.number().positive().default(25),
  ORDER_STAGE_SECONDS: z.coerce.number().int().positive().default(60),
  CONFIRMATION_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  HIGH_VALUE_THRESHOLD_INR: z.coerce.number().int().positive().default(2000),
  ENFORCE_OPEN_HOURS_CLOCK: z
    .string()
    .optional()
    .default("false")
    .transform((v) => v === "true" || v === "1"),
  EVAL_TOKEN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  AI_DAILY_LIMIT_PER_ADDRESS: z.coerce.number().int().positive().default(200),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): AppEnv {
  return EnvSchema.parse(process.env);
}

export const env = loadEnv();

export function parseOriginList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getActiveDataDir(): string {
  return path.resolve(__dirname, "../../../data/twiggy_genie_v1");
}
