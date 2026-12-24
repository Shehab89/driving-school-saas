import { after } from "next/server";
import { Flash, Shell, sp, type SearchParams } from "@/components/ui";
import { requireActor, requirePage } from "@/server/auth/session";
import { invitePlatformAdmin, platformTeam, resetPlatformAdminMfa, setPlatformAdminStatus, signOutPlatformAdmin } from "@/server/services/platform";
import { platformSettings } from "@/server/services/platform-settings";
import { deliverNotifications } from "@/server/jobs";
import { runAction, str } from "@/server/web";
import { getPt } from "@/i18n/server";
import { platformI18n } from "@/components/platform-parts";

async function invite(fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    await invitePlatformAdmin(str(fd, "email"), actor.userId);
    after(() => deliverNotifications(10).catch(() => undefined));
  }, { back: "/platform/team", okMessage: pt("Invitation sent") });
}

async function act(userId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  const op = str(fd, "op");
  await runAction(async () => {
    const actor = await requireActor("platform:manage_schools");
    if (op === "disable" || op === "enable") await setPlatformAdminStatus(userId, op === "disable" ? "disabled" : "active", actor.userId);
    else if (op === "signout") await signOutPlatformAdmin(userId, actor.userId);
    else if (op === "mfa") await resetPlatformAdminMfa(userId, str(fd, "reason"), actor.userId);
  }, { back: "/platform/team", okMessage: pt("Saved") });
}

/** The people who run Drivolt: invite, turn off, sign out, reset two-step sign-in. */
export default async function PlatformTeam({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const actor = await requirePage("platform:view_stats");
  const { pt, date } = await platformI18n();
  const [team, settings] = await Promise.all([platformTeam(), platformSettings()]);
  return (
    <Shell role={actor.role} title="Drivolt">
      <div className="page-title"><div><h1>{pt("Platform team")}</h1><p className="muted">{pt("Everyone here can see and change every school's plan and status. Invite only people you trust.")}</p></div></div>
      <Flash searchParams={q} />
      <div className="card table-wrap">
        <table>
          <thead><tr><th>{pt("E-mail")}</th><th>{pt("Status")}</th><th>{pt("Two-step sign-in")}</th><th>{pt("Last sign-in")}</th><th></th></tr></thead>
          <tbody>
            {team.map((m) => (
              <tr key={m.id}>
                <td dir="ltr" style={{ textAlign: "start" }}>{m.email}{m.id === actor.userId && <span className="badge info" style={{ marginInlineStart: 6 }}>{pt("you")}</span>}</td>
                <td><span className={`badge ${m.status === "active" ? "success" : m.status === "invited" ? "warning" : ""}`}>{m.status === "active" ? pt("Active") : m.status === "invited" ? pt("Invited") : pt("Turned off")}</span></td>
                <td>{m.mfa ? <span className="badge success">{pt("On")}</span> : <span className={`badge ${settings.require_mfa_platform ? "warning" : ""}`}>{pt("Off")}</span>}</td>
                <td className="small">{date(m.last_login_at)}</td>
                <td>
                  {m.id !== actor.userId && (
                    <form action={act.bind(null, m.id)} className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                      {m.status === "active" && <button name="op" value="signout" className="ghost sm">{pt("Sign out everywhere")}</button>}
                      {m.status === "active" && <button name="op" value="disable" className="ghost sm">{pt("Turn off")}</button>}
                      {m.status === "disabled" && <button name="op" value="enable" className="ghost sm">{pt("Turn on")}</button>}
                      {m.mfa && <><input name="reason" placeholder={pt("Why reset two-step?")} aria-label={pt("Why reset two-step?")} style={{ width: 170, minHeight: 32 }} /><button name="op" value="mfa" className="ghost sm">{pt("Reset two-step")}</button></>}
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form action={invite} className="card">
        <h2>{pt("Invite a platform admin")}</h2>
        <div className="row" style={{ gap: 8 }}>
          <input name="email" type="email" required placeholder="name@drivolt.nl" aria-label={pt("E-mail")} dir="ltr" style={{ flex: 1 }} />
          <button type="submit" className="primary">{pt("Send invitation")}</button>
        </div>
        <p className="small muted">{pt("They get an e-mail to set a password (valid for 7 days).")}{settings.require_mfa_platform ? ` ${pt("They must turn on two-step sign-in at their first sign-in.")}` : ""}</p>
      </form>
    </Shell>
  );
}
