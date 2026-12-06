import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  yPAYSTACK_SECRET_KEY: z.string().min(1).optional(),
  DATABASE_URL: z.url(),
  PORT: z.coerce.number().default(3000),
  JWT_SECRET: z.string().min(32),
  WHATSAPP_APP_SECRET: z.string().min(1),
  WHATSAPP_VERIFY_TOKEN: z.string().min(1),
    REDIS_URL: z.url(),
    
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  WHATSAPP_API_VERSION: z.string().default("v26.0"),

    GROQ_API_KEY: z.string().min(1).optional(),
  AI_MODEL: z.string().default("openai/gpt-oss-120b"),
});
export const env = envSchema.parse(process.env);