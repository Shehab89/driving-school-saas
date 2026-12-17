/** Typed, lazily-validated access to environment variables. */
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

export const env = {
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get databasePlatformUrl() {
    return required("DATABASE_PLATFORM_URL");
  },
  /** Connections per server process for tenant queries; platform queries get a third of it (at least 5). */
  get databasePoolMax() {
    const n = Number(process.env.DATABASE_POOL_MAX ?? 10);
    if (!Number.isInteger(n) || n < 2 || n > 200) throw new Error("DATABASE_POOL_MAX must be a whole number from 2 to 200");
    return n;
  },
  get appUrl() {
    return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get sessionSecret() {
    const s = required("SESSION_SECRET");
    if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
    return s;
  },
  get encryptionKey() {
    return required("ENCRYPTION_KEY");
  },
  get cronSecret() {
    const s = required("CRON_SECRET");
    if (s.length < 32) throw new Error("CRON_SECRET must be at least 32 characters");
    return s;
  },
  get emailProvider() {
    return process.env.EMAIL_PROVIDER ?? "console";
  },
  get emailFrom() {
    return process.env.EMAIL_FROM ?? "Driving School <no-reply@example.com>";
  },
  /** Sends per second per app process; match your Resend plan's API rate limit (default 2). */
  get emailMaxPerSecond() {
    const n = Number(process.env.EMAIL_MAX_PER_SECOND ?? 2);
    if (!(n > 0 && n <= 100)) throw new Error("EMAIL_MAX_PER_SECOND must be between 0 and 100");
    return n;
  },
  get resendApiKey() {
    return required("RESEND_API_KEY");
  },
  get paymentProvider() {
    return process.env.PAYMENT_PROVIDER ?? "stripe";
  },
  get stripeSecretKey() {
    return required("STRIPE_SECRET_KEY");
  },
  get stripeWebhookSecret() {
    return required("STRIPE_WEBHOOK_SECRET");
  },
  get metaAppSecret() {
    return required("META_APP_SECRET");
  },
  get whatsappVerifyToken() {
    return required("WHATSAPP_VERIFY_TOKEN");
  },
  get whatsappGraphVersion() {
    return process.env.WHATSAPP_GRAPH_VERSION ?? "v21.0";
  },
  /** Who runs DriveDesk, shown on the privacy statement (/privacy). Set these before the first school goes live. */
  get operator() {
    return {
      name: process.env.OPERATOR_NAME?.trim() || null,
      kvk: process.env.OPERATOR_KVK?.trim() || null,
      address: process.env.OPERATOR_ADDRESS?.trim() || null,
      privacyEmail: process.env.PRIVACY_EMAIL?.trim() || null,
    };
  },
  get agentModel() {
    return process.env.AGENT_MODEL ?? "claude-opus-5-5";
  },
};
