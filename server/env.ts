import fs from 'node:fs';
import path from 'node:path';
import { config as loadEnvFile } from 'dotenv';

const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  loadEnvFile({ path: envPath, override: false });
}

export const env = {
  PORT: Number(process.env.PORT) || 4000,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_BRAND_DNA_MODEL: process.env.OPENAI_BRAND_DNA_MODEL
};

export function requireOpenAIKey(): void {
  if (!env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required to run the Brand DNA analysis.');
  }
}
