import { Flash, Shell, sp, type SearchParams } from "@/components/ui";
import { requireActor, requirePage } from "@/server/auth/session";
import { PLAN_FEATURES, createPlan, listPlans, updatePlan } from "@/server/services/platform";
import { platformSettings } from "@/server/services/platform-settings";
import { bool, runAction, str } from "@/server/web";
import { getPt } from "@/i18n/server";
import { platformI18n } from "@/components/platform-parts";
import type { PortalTranslate } from "@/i18n/portal";

function planInput(fd: FormData) {
  const euros = str(fd, "price").replace(",", ".");
  return {
    name: str(fd, "name"),
    monthly_price_cents: Math.round(Number(euros) * 100),
    max_instructors: str(fd, "max_instructors"),
    max_active_students: str(fd, "max_active_students"),
    features: Object.fromEntries(PLAN_FEATURES.map((f) => [f, bool(fd, `f_${f}`)])),
    is_active: bool(fd, "is_active"),
  };
}

async function save(planId: string, fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_subscriptions");
    await updatePlan(planId, planInput(fd), actor.userId);
  }, { back: "/platform/plans", okMessage: pt("Plan saved") });
}

async function create(fd: FormData) {
  "use server";
  const pt = await getPt();
  await runAction(async () => {
    const actor = await requireActor("platform:manage_subscriptions");
    await createPlan({ ...planInput(fd), code: str(fd, "code") }, actor.userId);
  }, { back: "/platform/plans", okMessage: pt("Plan created") });
}

function featureLabels(pt: PortalTranslate): Record<(typeof PLAN_FEATURES)[number], string> {
  return { solo_app: pt("One-person school app"), reports: pt("Reports"), stripe: pt("Online payments (Stripe)"), whatsapp_ai: pt("WhatsApp assistant"), priority_support: pt("Priority support") };
}

function PlanFields({ pt, p }: { pt: PortalTranslate; p?: { name: string; monthly_price_cents: number; max_instructors: number | null; max_active_students: number | null; features: Record<string, boolean>; is_active: boolean } }) {
  const F = featureLabels(pt);
  return (
    <>
      <div className="fields">
        <div className="field"><label>{pt("Name")}<input name="name" defaultValue={p?.name} required /></label></div>
        <div className="field"><label>{pt("Price per month in euro, excl. BTW")}<input name="price" inputMode="decimal" defaultValue={p ? (p.monthly_price_cents / 100).toFixed(2) : ""} required dir="ltr" /></label></div>
        <div className="field"><label>{pt("Most instructors (empty = no limit)")}<input name="max_instructors" inputMode="numeric" defaultValue={p?.max_instructors ?? ""} dir="ltr" /></label></div>
        <div className="field"><label>{pt("Most active students (empty = no limit)")}<input name="max_active_students" inputMode="numeric" defaultValue={p?.max_active_students ?? ""} dir="ltr" /></label></div>
      </div>
      <div className="row" style={{ flexWrap: "wrap", gap: 14, margin: "6px 0 10px" }}>
        {PLAN_FEATURES.map((f) => <label key={f} className="check"><input type="checkbox" name={`f_${f}`} defaultChecked={!!p?.features?.[f]} /> {F[f]}</label>)}
        <label className="check"><input type="checkbox" name="is_active" defaultChecked={p ? p.is_active : true} /> {pt("Offered to new schools")}</label>
      </div>
    </>
  );
}

/** Plans and prices: what schools can buy, with their limits. */
export default async function PlatformPlans({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const actor = await requirePage("platform:view_stats");
  const { pt, money } = await platformI18n();
  const [plans, settings] = await Promise.all([listPlans(), platformSettings()]);
  return (
    <Shell role={actor.role} title="Drivolt">
      <div className="page-title"><div><h1>{pt("Plans & prices")}</h1><p className="muted">{pt("A price change applies to every school on that plan from its next invoice. Existing schools keep their plan when you stop offering it.")}</p></div></div>
      <Flash searchParams={q} />
      <div className="kpi-grid">
        {plans.filter((p) => p.is_active).map((p) => (
          <div key={p.id} className="card ch-tile">
            <div className="ch-tile-label">{p.name}{p.code === settings.default_plan_code ? ` · ${pt("default")}` : ""}</div>
            <div className="ch-tile-value num">{money(p.monthly_price_cents)}</div>
            <div className="kpi-sub">{pt("{count} schools", { count: p.schools })} · {pt("{count} paying", { count: p.paying })} · {money(p.paying * p.monthly_price_cents)} {pt("a month")}</div>
          </div>
        ))}
      </div>
      {plans.map((p) => (
        <details key={p.id} className="card">
          <summary className="spread"><span><strong>{p.name}</strong> <span className="small muted" dir="ltr">{p.code}</span>{!p.is_active && <span className="badge" style={{ marginInlineStart: 8 }}>{pt("Not offered")}</span>}</span><span className="num">{money(p.monthly_price_cents)}</span></summary>
          <form action={save.bind(null, p.id)} style={{ marginTop: 12 }}>
            <PlanFields pt={pt} p={p} />
            <button type="submit" className="primary">{pt("Save plan")}</button>
          </form>
        </details>
      ))}
      <details className="card">
        <summary><strong>{pt("New plan")}</strong></summary>
        <form action={create} style={{ marginTop: 12 }}>
          <div className="field"><label>{pt("Code (letters and digits, cannot change later)")}<input name="code" required pattern="[a-z0-9][a-z0-9_\-]{1,30}" dir="ltr" /></label></div>
          <PlanFields pt={pt} />
          <button type="submit" className="primary">{pt("Create plan")}</button>
        </form>
      </details>
    </Shell>
  );
}
