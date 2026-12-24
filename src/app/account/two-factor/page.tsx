import QRCode from "qrcode";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Flash, Shell, sp, type SearchParams } from "@/components/ui";
import { getActor } from "@/server/auth/session";
import { schoolBrand, schoolHeader } from "@/server/school";
import { confirmMfaSetup, disableMfa, mfaRequiredFor, mfaStatus, pendingMfaSetup, regenerateRecoveryCodes, startMfaSetup } from "@/server/services/mfa";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { UnauthorizedError } from "@/lib/errors";
import { runAction, str } from "@/server/web";
import { getPt } from "@/i18n/server";
import { platformI18n } from "@/components/platform-parts";
import { homePathForActor } from "@/server/auth/home";

const CODES_COOKIE = "dsa_mfa_codes";
const BACK = "/account/two-factor";

/** Recovery codes are shown once: kept encrypted in a 10-minute cookie until the person says they saved them. */
async function stashCodes(codes: string[]) {
  (await cookies()).set(CODES_COOKIE, encryptSecret(JSON.stringify(codes)), { httpOnly: true, sameSite: "strict", path: BACK, maxAge: 600, secure: process.env.NODE_ENV === "production" && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(process.env.APP_URL ?? "") });
}

async function signedIn() {
  const a = await getActor();
  if (!a) throw new UnauthorizedError();
  return a;
}

async function start() {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    await startMfaSetup((await signedIn()).userId);
  }, { back: BACK, okMessage: pt("Now scan the QR code with your app.") });
}

async function confirm(fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const codes = await confirmMfaSetup((await signedIn()).userId, str(fd, "code"));
    await stashCodes(codes);
  }, { back: BACK, okMessage: pt("Two-step sign-in is on.") });
}

async function renew(fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    await stashCodes(await regenerateRecoveryCodes((await signedIn()).userId, str(fd, "code")));
  }, { back: BACK, okMessage: pt("New recovery codes made. The old ones no longer work.") });
}

async function turnOff(fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    await disableMfa((await signedIn()).userId, str(fd, "password"), str(fd, "code"));
  }, { back: BACK, success: "/login", okMessage: pt("Two-step sign-in is off. Please sign in again.") });
}

async function savedCodes() {
  "use server";
  (await cookies()).delete({ name: CODES_COOKIE, path: BACK });
  const a = await getActor();
  redirect(a ? await homePathForActor(a) : "/login");
}

/** Turn two-step sign-in on or off, and manage recovery codes. Open to owners, office staff and platform admins. */
export default async function TwoFactorPage({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const actor = await getActor();
  if (!actor) redirect("/login");
  if (actor.role === "student" || actor.role === "instructor") redirect("/account");
  const { pt, date } = await platformI18n();
  const [status, required] = await Promise.all([mfaStatus(actor.userId), mfaRequiredFor(actor.role)]);
  const pending = status.enabled ? null : await pendingMfaSetup(actor.userId);
  const qr = pending ? await QRCode.toString(pending.uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) : null;
  const stash = (await cookies()).get(CODES_COOKIE)?.value;
  let codes: string[] | null = null;
  try {
    codes = stash && status.enabled ? (JSON.parse(decryptSecret(stash)) as string[]) : null;
  } catch {
    codes = null;
  }
  const title = actor.schoolId ? (await schoolHeader(actor.schoolId)).name : "Drivolt";
  return (
    <Shell role={actor.role} title={title} brand={actor.schoolId ? await schoolBrand(actor.schoolId) : undefined}>
      <div className="narrow" style={{ maxWidth: 680 }}>
        <div className="page-title"><div><h1>{pt("Two-step sign-in")}</h1><p className="muted">{pt("After your password, Drivolt also asks for a code from an app on your phone. Someone who learns your password still cannot get in.")}</p></div></div>
        <Flash searchParams={q} />
        {required && !status.enabled && <div className="platform-notice warning">{pt("Your role must use two-step sign-in. Set it up now to continue; it takes two minutes.")}</div>}

        {codes && (
          <section className="card" style={{ borderColor: "var(--accent)" }}>
            <h2>{pt("Your recovery codes")}</h2>
            <p>{pt("Write these down or print them and keep them somewhere safe. Each code works once, if you lose your phone. You will not see them again.")}</p>
            <div className="codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
            <form action={savedCodes} style={{ marginTop: 14 }}><button type="submit" className="primary">{pt("I saved my codes")}</button></form>
          </section>
        )}

        {status.enabled ? (
          <>
            <section className="card">
              <p><span className="badge success">{pt("On")}</span> {pt("Since {date}", { date: date(status.enabledAt) })} · {pt("{count} recovery codes left", { count: status.recoveryLeft })}</p>
              <form action={renew} className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <input name="code" required inputMode="numeric" autoComplete="one-time-code" placeholder={pt("Code from the app")} aria-label={pt("Code from the app")} dir="ltr" style={{ width: 170 }} />
                <button type="submit">{pt("Make new recovery codes")}</button>
              </form>
            </section>
            {!required && (
              <details className="card">
                <summary>{pt("Turn two-step sign-in off")}</summary>
                <form action={turnOff} className="fields" style={{ marginTop: 10 }}>
                  <div className="field"><label htmlFor="pw">{pt("Your password")}</label><input id="pw" name="password" type="password" required autoComplete="current-password" dir="ltr" /></div>
                  <div className="field"><label htmlFor="offcode">{pt("Code from the app")}</label><input id="offcode" name="code" required autoComplete="one-time-code" dir="ltr" /></div>
                  <div><button type="submit" className="danger">{pt("Turn off")}</button></div>
                </form>
              </details>
            )}
          </>
        ) : pending ? (
          <section className="card">
            <ol>
              <li>{pt("Install an authenticator app on your phone, for example Google Authenticator or Microsoft Authenticator.")}</li>
              <li>{pt("In the app, add an account and scan this QR code.")}</li>
            </ol>
            <div className="qr-box" dangerouslySetInnerHTML={{ __html: qr! }} />
            <p className="small muted">{pt("Cannot scan? Type this key in the app instead:")} <code dir="ltr" data-testid="mfa-secret" style={{ wordBreak: "break-all" }}>{pending.secret.match(/.{1,4}/g)!.join(" ")}</code></p>
            <form action={confirm} className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <label htmlFor="code" style={{ width: "100%" }}>{pt("3. Type the 6-digit code the app shows")}</label>
              <input id="code" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={8} dir="ltr" style={{ width: 160, fontSize: 20, letterSpacing: 3 }} />
              <button type="submit" className="primary">{pt("Turn on")}</button>
            </form>
          </section>
        ) : (
          <form action={start} className="card">
            <p><span className="badge">{pt("Off")}</span></p>
            <button type="submit" className="primary">{pt("Set up two-step sign-in")}</button>
          </form>
        )}
      </div>
    </Shell>
  );
}
