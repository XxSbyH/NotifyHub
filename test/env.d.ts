import type { AppEnv } from "../src/types";

declare module "cloudflare:workers" {
  interface ProvidedEnv extends AppEnv {}
}

export {};
