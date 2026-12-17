import type { Metadata } from "next";
import { Logo } from "@/components/brand";
import { LanguageSwitcher } from "@/components/language-switcher";
import { sp, type SearchParams } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { env } from "@/lib/env";
import { one, withPlatform } from "@/lib/db";
import { PRIVACY, VERSION } from "./content";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Privacy · DriveDesk" };

/** The school a link came from (/privacy?school=<slug>), so the student sees who the controller is (GDPR art. 13(1)(a)). */
async function schoolContact(slug: string | undefined) {
  if (!slug || !/^[a-z0-9-]{3,63}$/.test(slug)) return null;
  return withPlatform((tx) =>
    one<{ name: string; email: string | null; phone: string | null }>(
      tx,
      `SELECT name, email, phone FROM schools WHERE slug = $1 AND status IN ('trial','active')`,
      [slug],
    ),
  );
}

/** Public privacy statement and cookie information, in the visitor's language. */
export default async function PrivacyPage({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const { t, locale, f } = await getI18n();
  const text = PRIVACY[locale];
  const op = env.operator;
  const operator = op.name ? [op.name, op.kvk ? `KvK ${op.kvk}` : null, op.address].filter(Boolean).join(", ") : text.operatorMissing;
  const contact = op.privacyEmail ?? text.operatorMissing;
  const school = await schoolContact(q.school);
  const sections = text.sections({ operator, contact });
  return (
    <main className="container narrow" style={{ paddingTop: 32, maxWidth: 760, paddingBottom: 48 }}>
      <div className="spread" style={{ marginBottom: 24 }}>
        <Logo size={30} />
        <LanguageSwitcher current={locale} label={t("common.language")} />
      </div>
      <h1>{text.title}</h1>
      <p className="muted small">{text.version.replace("{date}", f.date(new Date(`${VERSION}T12:00:00Z`)))}</p>
      {school && (
        <p className="card" style={{ background: "var(--accent-soft)", borderColor: "transparent" }}>
          {text.schoolBox.replace("{school}", school.name).replace("{email}", school.email ?? school.phone ?? "—")}
        </p>
      )}
      <nav className="chips" aria-label={text.title} style={{ marginBottom: 16 }}>
        {sections.map((s) => <a key={s.id} className="chip" href={`#${s.id}`}>{s.title}</a>)}
      </nav>
      {sections.map((s) => (
        <section key={s.id} id={s.id} className="card">
          <h2>{s.title}</h2>
          {s.body.map((b, i) => (Array.isArray(b) ? <ul key={i}>{b.map((li) => <li key={li}>{li}</li>)}</ul> : <p key={i}>{b}</p>))}
        </section>
      ))}
    </main>
  );
}
