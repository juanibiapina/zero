import type { OrgDO } from "./OrgDO";
import type { ProjectVaultDO } from "./ProjectVaultDO";

export interface Env {
  ENVIRONMENT?: string;
  MASTER_KEY: string;
  CLERK_SECRET_KEY: string;
  CLERK_PUBLISHABLE_KEY: string;
  CLERK_WEBHOOK_SIGNING_SECRET: string;
  DISCORD_SIGNUP_WEBHOOK_URL: string;
  POSTHOG_HOST: string;
  POSTHOG_PROJECT_TOKEN: string;
  ORGDO: DurableObjectNamespace<OrgDO>;
  PROJECTVAULTDO: DurableObjectNamespace<ProjectVaultDO>;
  APIKEYS: KVNamespace;
  VAULT_RATE_LIMITER: RateLimit;
  /**
   * Guards the unauthenticated CI exchange. Keyed by client IP: the repository
   * ids in an unverified token are attacker-chosen, so limiting by them limits
   * nothing.
   */
  CI_TOKEN_RATE_LIMITER: RateLimit;
}
