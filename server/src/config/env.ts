import { fileURLToPath } from "node:url";

// The .env file lives at the repo root (artbid/.env), next to .env.example.
try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // No .env file: rely on real environment variables.
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return value;
}

export const env = {
  MONGODB_URI: required("MONGODB_URI"),
  JWT_SECRET: process.env.JWT_SECRET ?? "change_me",
  CLIENT_URL: process.env.CLIENT_URL ?? "http://localhost:5173",
  PORT: Number(process.env.PORT ?? 5000),
};
