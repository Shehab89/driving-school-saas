import Link from "next/link";
import { flashUrl } from "@/lib/flash";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Flash } from "@/components/ui";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo, Mark } from "@/components/brand";
import { isLocale, type Locale, type Translate } from "@/i18n";
import { getI18n, setLocaleCookie } from "@/i18n/server";
import { createMfaChallenge, createSession } from "@/server/auth/session";
import { mfaStatus } from "@/server/services/mfa";
import { login } from "@/server/services/auth";
import { homePathFor, type Role } from "@/lib/rbac";
import { str } from "@/server/web";
import { allow, clientIp } from "@/lib/rate-limit";

export type LoginApp = "student" | "instructor" | "portal";

const ALLOWED: Record<LoginApp, Role[] | null> = {
  student: ["student"],
  instructor: ["instructor", "school_owner", "school_admin"],
  portal: null,
};

async function loginAction(app: LoginApp, fd: FormData) {
  "use server";
  const { t } = await getI18n();
  const self = app === "portal" ? "/login" : `/login/${app}`;
  const email = str(fd, "email").toLowerCase();
  const ip = clientIp(await headers());
  // Blunt credential stuffing: cap attempts per IP and per targeted account, independently.
  const withinIpLimit = await allow(`login:ip:${ip}`, 20, 60_000);
  const withinAccountLimit = await allow(`login:email:${email}`, 8, 60_000);
  if (!withinIpLimit || !withinAccountLimit) {
    redirect(flashUrl(self, "error", t("auth.tooManyAttempts")));
  }
  const result = await login(email, str(fd, "password"), str(fd, "school") || undefined);
  if (!result.ok) {
    const msg = result.reason === "choose_school" ? t("auth.chooseSchool") : t("auth.invalid");
    redirect(flashUrl(self, "error", msg, result.reason === "choose_school" ? { school: "1" } : {}));
  }
  const allowed = ALLOWED[app];
  if (allowed && !allowed.includes(result.role)) {
    redirect(flashUrl(self, "error", t(app === "student" ? "auth.wrongRoleStudent" : "auth.wrongRoleInstructor")));
  }
  // Restore the language the user chose last time.
  if (isLocale(result.locale)) await setLocaleCookie(result.locale);
  const claims = { sub: result.userId, sid: result.schoolId, role: result.role, tv: result.tokenVersion };
  // Accounts with two-factor sign-in get their session only after the code (see /login/verify).
  if ((await mfaStatus(result.userId)).enabled) {
    await createMfaChallenge({ ...claims, app });
    redirect("/login/verify");
  }
  await createSession(claims);
  redirect(afterSignIn(app, result.role));
}

/** School owners go through "/" so a one-person school lands in its single app. */
export function afterSignIn(app: string, role: Role): string {
  return app === "portal" ? (role === "school_owner" ? "/" : homePathFor(role)) : `/${app}`;
}

export function LoginForm({ app, t, locale, params }: { app: LoginApp; t: Translate; locale: Locale; params: Record<string, string> }) {
  const appName = app === "portal" ? "Drivolt" : t(app === "student" ? "apps.student" : "apps.instructor");
  return (
    <main className="container narrow" style={{ paddingTop: 32, maxWidth: 440 }}>
      <div className="spread" style={{ marginBottom: 28 }}>
        <Logo size={30} />
        <LanguageSwitcher current={locale} label={t("common.language")} />
      </div>
      {app !== "portal" && (
        <div className="row" style={{ marginBottom: 14 }}>
          <Mark variant={app} size={52} />
          <span className="eyebrow">{appName}</span>
        </div>
      )}
      <h1>{app === "portal" ? t("auth.signIn") : t("auth.signInTo", { app: appName })}</h1>
      <Flash searchParams={params} />
      <form action={loginAction.bind(null, app)} className="card">
        <div className="field">
          <label htmlFor="email">{t("auth.email")}</label>
          <input id="email" name="email" type="email" dir="ltr" autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="password">{t("auth.password")}</label>
          <input id="password" name="password" type="password" dir="ltr" autoComplete="current-password" required />
        </div>
        {/* Almost everyone has one school: the school ID stays folded away until the sign-in asks for it. */}
        <details className="field login-school" open={params.school === "1"}>
          <summary className="muted small">{t("auth.schoolId")} ({t("auth.schoolIdHint")})</summary>
          <input id="school" name="school" dir="ltr" placeholder="abc-driving" aria-label={t("auth.schoolId")} autoFocus={params.school === "1"} style={{ marginTop: 6 }} />
        </details>
        <button className="primary block" type="submit">{t("auth.signIn")}</button>
        <p className="small" style={{ marginTop: 12, marginBottom: 0 }}>
          <Link href={app === "portal" ? "/forgot" : `/forgot?app=${app}`}>{t("auth.forgotPassword")}</Link>
        </p>
      </form>
      {app !== "instructor" && (
        <div className="card spread" style={{ background: "var(--accent-soft)", borderColor: "transparent", gap: 12, flexWrap: "wrap" }}>
          <div>
            <strong>{t("join.newStudent")}</strong>
            <div className="muted small">{t("join.newStudentText")}</div>
          </div>
          <Link className="btn primary" href="/join">{t("join.signUp")}</Link>
        </div>
      )}
      <p className="muted small">{t("auth.otherApps")}</p>
      <div className="auth-apps">
        {app !== "student" && <Link href="/login/student"><Mark variant="student" size={30} />{t("apps.student")}</Link>}
        {app !== "instructor" && <Link href="/login/instructor"><Mark variant="instructor" size={30} />{t("apps.instructor")}</Link>}
        {app !== "portal" && <Link href="/login"><Mark variant="company" size={30} />Drivolt</Link>}
      </div>
      <p className="small muted" style={{ textAlign: "center", marginTop: 20 }}><Link href="/privacy">{t("legal.privacy")}</Link></p>
    </main>
  );
}
