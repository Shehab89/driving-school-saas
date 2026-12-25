import { connect, type ClientHttp2Session } from "node:http2";
import { importPKCS8, SignJWT } from "jose";
import webpush from "web-push";
import { log } from "@/lib/log";

/** One device to send to. */
export interface PushTarget {
  platform: "android" | "ios" | "web";
  appId: string;
  /** For "web": the browser's push endpoint URL. */
  token: string;
  apnsEnv: "sandbox" | "production" | null;
  webKeys?: { p256dh: string; auth: string } | null;
}

/** Contact for the push services: VAPID_SUBJECT, else the app's https address. */
function vapidSubject() {
  const set = process.env.VAPID_SUBJECT?.trim();
  if (set) return set;
  const app = process.env.APP_URL ?? "";
  return app.startsWith("https://") ? app : "https://drivolt.nl";
}

/** The VAPID public key the browser needs to subscribe; null when web push is not set up. */
export function webPushPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}
export interface PushMessage {
  title: string;
  body: string;
  path: string;
  /** Collapses repeats on the phone (one notification per lesson and type). */
  tag: string;
}
/** ok: delivered to the push service. gone: the token is dead (app removed, signed out); delete it. */
export type PushResult = "ok" | "gone";

export interface PushProvider {
  readonly name: string;
  send(target: PushTarget, msg: PushMessage): Promise<PushResult>;
}

/** Test/dev provider: keeps what would have been sent. */
export class ConsolePushProvider implements PushProvider {
  readonly name = "console";
  readonly sent: { target: PushTarget; msg: PushMessage }[] = [];
  readonly goneTokens = new Set<string>();
  async send(target: PushTarget, msg: PushMessage): Promise<PushResult> {
    if (this.goneTokens.has(target.token)) return "gone";
    this.sent.push({ target, msg });
    if (process.env.NODE_ENV !== "test") console.log(`[push] ${target.platform} ${target.appId} "${msg.title}: ${msg.body}" -> ${msg.path}`);
    return "ok";
  }
}

/**
 * Real provider: Firebase Cloud Messaging for Android, Apple's push service (APNs) for
 * iPhone. Both are free. Configured with environment variables (see .env.example):
 *  - FCM_SERVICE_ACCOUNT: the Firebase service-account JSON (or base64 of it)
 *  - APNS_KEY (.p8 text), APNS_KEY_ID, APNS_TEAM_ID
 * A platform without its keys is skipped (logged once), so Android can go live first.
 */
export class LivePushProvider implements PushProvider {
  readonly name = "live";
  private google: { token: string; expires: number } | null = null;
  private apple: { jwt: string; made: number } | null = null;
  private h2: Partial<Record<"sandbox" | "production", ClientHttp2Session>> = {};
  private warned = new Set<string>();
  /** Sends one Web Push request; replaced in tests. */
  webSend: typeof webpush.sendNotification = (sub, payload, options) => webpush.sendNotification(sub, payload, options);

  async send(target: PushTarget, msg: PushMessage): Promise<PushResult> {
    if (target.platform === "web") return this.web(target, msg);
    return target.platform === "android" ? this.fcm(target, msg) : this.apns(target, msg);
  }

  // ---- Browsers: Web Push (free, no account; keys made with `npx web-push generate-vapid-keys`) ----
  private async web(target: PushTarget, msg: PushMessage): Promise<PushResult> {
    const pub = webPushPublicKey(), priv = process.env.VAPID_PRIVATE_KEY?.trim();
    if (!pub || !priv || !target.webKeys) return this.skip("browser (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)");
    try {
      await this.webSend(
        { endpoint: target.token, keys: target.webKeys },
        JSON.stringify({ title: msg.title, body: msg.body, path: msg.path, tag: msg.tag, app: target.appId.replace(/^web\./, "") }),
        {
          vapidDetails: { subject: vapidSubject(), publicKey: pub, privateKey: priv },
          TTL: 3600,
          urgency: "high",
          topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
        },
      );
      return "ok";
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return "gone";
      throw new Error(`webpush ${status ?? ""}: ${String((err as { body?: string }).body ?? err).slice(0, 300)}`);
    }
  }

  private skip(what: string): PushResult {
    if (!this.warned.has(what)) log.warn("push.not_configured", { what });
    this.warned.add(what);
    // Not "gone": the device stays registered until the keys are set.
    return "ok";
  }

  // ---- Android: FCM HTTP v1 ----
  private serviceAccount(): { project_id: string; client_email: string; private_key: string } | null {
    const raw = process.env.FCM_SERVICE_ACCOUNT?.trim();
    if (!raw) return null;
    return JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
  }

  private async googleToken(sa: { client_email: string; private_key: string }) {
    if (this.google && this.google.expires > Date.now() + 60_000) return this.google.token;
    const now = Math.floor(Date.now() / 1000);
    const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(sa.client_email)
      .setAudience("https://oauth2.googleapis.com/token")
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(await importPKCS8(sa.private_key, "RS256"));
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    });
    if (!res.ok) throw new Error(`google oauth ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    this.google = { token: j.access_token, expires: Date.now() + j.expires_in * 1000 };
    return j.access_token;
  }

  private async fcm(target: PushTarget, msg: PushMessage): Promise<PushResult> {
    const sa = this.serviceAccount();
    if (!sa) return this.skip("android (FCM_SERVICE_ACCOUNT)");
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${await this.googleToken(sa)}`, "content-type": "application/json" },
      // Data-only, high priority: the app draws the notification itself (also when in the
      // foreground) and opens msg.path when it is tapped.
      body: JSON.stringify({ message: { token: target.token, android: { priority: "high", collapse_key: msg.tag, ttl: "3600s" }, data: { title: msg.title, body: msg.body, path: msg.path, tag: msg.tag } } }),
    });
    if (res.ok) return "ok";
    const text = await res.text();
    if (res.status === 404 || (res.status === 400 && /UNREGISTERED|registration token/i.test(text))) return "gone";
    throw new Error(`fcm ${res.status}: ${text.slice(0, 300)}`);
  }

  // ---- iPhone: APNs over HTTP/2 with a token (.p8) key ----
  private async appleJwt() {
    const key = process.env.APNS_KEY?.trim(), keyId = process.env.APNS_KEY_ID, team = process.env.APNS_TEAM_ID;
    if (!key || !keyId || !team) return null;
    // Apple wants the token refreshed at most every 20-60 minutes.
    if (this.apple && Date.now() - this.apple.made < 40 * 60_000) return this.apple.jwt;
    const pem = key.includes("BEGIN") ? key : Buffer.from(key, "base64").toString("utf8");
    const jwt = await new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: keyId }).setIssuer(team).setIssuedAt().sign(await importPKCS8(pem, "ES256"));
    this.apple = { jwt, made: Date.now() };
    return jwt;
  }

  private session(env: "sandbox" | "production") {
    const s = this.h2[env];
    if (s && !s.closed && !s.destroyed) return s;
    const fresh = connect(env === "sandbox" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");
    fresh.on("error", (err) => log.warn("push.apns_session_error", { err: String(err) }));
    fresh.unref();
    this.h2[env] = fresh;
    return fresh;
  }

  private async apns(target: PushTarget, msg: PushMessage): Promise<PushResult> {
    const jwt = await this.appleJwt();
    if (!jwt) return this.skip("iphone (APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID)");
    const body = JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: "default", "thread-id": msg.tag }, path: msg.path });
    const { status, text } = await new Promise<{ status: number; text: string }>((resolve, reject) => {
      const req = this.session(target.apnsEnv ?? "production").request({
        ":method": "POST",
        ":path": `/3/device/${target.token}`,
        authorization: `bearer ${jwt}`,
        "apns-topic": target.appId,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-collapse-id": msg.tag.slice(0, 64),
        "content-type": "application/json",
      });
      let status = 0, text = "";
      req.setEncoding("utf8");
      req.on("response", (h) => { status = Number(h[":status"]); });
      req.on("data", (c: string) => { text += c; });
      req.on("end", () => resolve({ status, text }));
      req.on("error", reject);
      req.setTimeout(10_000, () => req.close());
      req.end(body);
    });
    if (status === 200) return "ok";
    if (status === 410 || (status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(text))) return "gone";
    throw new Error(`apns ${status}: ${text.slice(0, 300)}`);
  }
}

let provider: PushProvider | null = null;
export function getPushProvider(): PushProvider {
  if (!provider) provider = process.env.PUSH_PROVIDER === "live" ? new LivePushProvider() : new ConsolePushProvider();
  return provider;
}
export function setPushProvider(p: PushProvider) {
  provider = p;
}
