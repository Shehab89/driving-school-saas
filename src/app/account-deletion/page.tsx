import type { Metadata } from "next";
import { Logo } from "@/components/brand";
import { LanguageSwitcher } from "@/components/language-switcher";
import { sp, type SearchParams } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { env } from "@/lib/env";
import { ACCOUNT_DELETION } from "./content";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Delete your account · Drivolt" };

/**
 * Public page on how to delete an account, with or without the app. This is the
 * "delete account" web address that Google Play and the App Store ask for.
 */
export default async function AccountDeletionPage({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const { t, locale } = await getI18n();
  const text = ACCOUNT_DELETION[locale];
  const contact = env.operator.privacyEmail ?? text.missingContact;
  return (
    <main className="container narrow" style={{ paddingTop: 32, maxWidth: 760, paddingBottom: 48 }}>
      <div className="spread" style={{ marginBottom: 24 }}>
        <Logo size={30} />
        <LanguageSwitcher current={locale} label={t("common.language")} />
      </div>
      <h1>{text.title}</h1>
      {q.done === "1" && <p className="flash ok" role="status">{text.done}</p>}
      <p>{text.intro}</p>
      <section className="card">
        <h2>{text.students.title}</h2>
        <ol>{text.students.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        <p>{text.students.after}</p>
      </section>
      <section className="card">
        <h2>{text.others.title}</h2>
        <p>{text.others.body}</p>
      </section>
      <section className="card">
        <h2>{text.noApp.title}</h2>
        <p>{text.noApp.body.replace("{contact}", contact)}</p>
      </section>
      <section className="card">
        <h2>{text.kept.title}</h2>
        <ul>{text.kept.items.map((s) => <li key={s}>{s}</li>)}</ul>
        <p><strong>{text.timing}</strong></p>
      </section>
      <p><a href="/privacy">{text.privacyLink}</a></p>
    </main>
  );
}
