import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Flash, sp, type SearchParams } from "@/components/ui";
import { Logo } from "@/components/brand";
import { LanguageSwitcher } from "@/components/language-switcher";
import { flashUrl } from "@/lib/flash";
import { allow, clientIp } from "@/lib/rate-limit";
import { getI18n } from "@/i18n/server";
import { clearMfaChallenge, createSession, readMfaChallenge } from "@/server/auth/session";
import { checkSignInCode } from "@/server/services/mfa";
import { str } from "@/server/web";
import { afterSignIn } from "../form";

async function verify(fd: FormData) {
  "use server";
  const { t } = await getI18n();
  const c = await readMfaChallenge();
  if (!c) redirect(flashUrl("/login", "error", t("auth.mfaExpired")));
  // Five tries a minute per account and twenty per address: a 6-digit code cannot be guessed that way.
  const ip = clientIp(await headers());
  if (!(await allow(`mfa:user:${c.sub}`, 5, 60_000)) || !(await allow(`mfa:ip:${ip}`, 20, 60_000))) {
    redirect(flashUrl("/login/verify", "error", t("auth.tooManyAttempts")));
  }
  const r = await checkSignInCode(c.sub, str(fd, "code"));
  if (!r.ok) redirect(flashUrl("/login/verify", "error", t("auth.mfaWrong")));
  await clearMfaChallenge();
  await createSession({ sub: c.sub, sid: c.sid, role: c.role, tv: c.tv });
  const next = afterSignIn(c.app, c.role);
  redirect(r.usedRecovery ? flashUrl("/account/two-factor", "ok", t("auth.mfaRecoveryUsed")) : next);
}

async function cancel() {
  "use server";
  await clearMfaChallenge();
  redirect("/login");
}

/** Second sign-in step for accounts with two-factor: the code from the authenticator app. */
export default async function VerifyPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await sp(searchParams);
  const { t, locale } = await getI18n();
  if (!(await readMfaChallenge())) redirect(flashUrl("/login", "error", t("auth.mfaExpired")));
  return (
    <main className="container narrow" style={{ paddingTop: 32, maxWidth: 440 }}>
      <div className="spread" style={{ marginBottom: 28 }}>
        <Logo size={30} />
        <LanguageSwitcher current={locale} label={t("common.language")} />
      </div>
      <h1>{t("auth.mfaTitle")}</h1>
      <Flash searchParams={params} />
      <form action={verify} className="card">
        <p>{t("auth.mfaIntro")}</p>
        <div className="field">
          <label htmlFor="code">{t("auth.mfaCode")}</label>
          <input id="code" name="code" dir="ltr" inputMode="text" autoComplete="one-time-code" autoFocus required maxLength={20} style={{ fontSize: 22, letterSpacing: 4, textAlign: "center" }} />
        </div>
        <button className="primary block" type="submit">{t("auth.mfaVerify")}</button>
        <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>{t("auth.mfaRecoveryHint")}</p>
      </form>
      <form action={cancel}>
        <button type="submit" className="ghost sm">{t("auth.mfaCancel")}</button>
      </form>
      <p className="small muted" style={{ textAlign: "center", marginTop: 20 }}><Link href="/privacy">{t("legal.privacy")}</Link></p>
    </main>
  );
}
