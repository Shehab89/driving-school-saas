import Link from "next/link";
import { notFound } from "next/navigation";
import { idOr404 } from "@/server/web";
import { many, one, withTenant } from "@/lib/db";
import { can } from "@/lib/rbac";
import { durationMinutes } from "@/lib/time";
import { Flash, StatusBadge, sp, type SearchParams } from "@/components/ui";
import { schoolI18n } from "@/server/school";
import { requireSchoolPage } from "@/server/auth/session";
import { loadSchoolContext } from "@/server/scheduling/loader";
import { cancelAction, completeAction, confirmAction, noShowAction, placesAction, requestPaymentAction, setPriceAction, startAction } from "./actions";
import { routeUrl } from "@/lib/travel";
import { Stars } from "@/components/ui";
import { TopicTags } from "@/components/topic-picker";
import { topicsForLessons } from "@/server/services/topics";
import { reviewsForLessons } from "@/server/services/reviews";
import { userPrincipal } from "@/server/principal";

export default async function LessonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const id = idOr404((await params).id);
  const q = await sp(searchParams);
  const actor = await requireSchoolPage("lessons:operate_own");
  const { t, f, locale } = await schoolI18n(actor.schoolId);

  const d = await withTenant(actor.schoolId, async (tx) => {
    const lesson = await one<{
      id: string; status: string; start_time: Date; end_time: Date; lesson_number: number; lesson_name: string | null; price_cents: number; currency: string;
      payment_status: string; price_overridden: boolean; cancellation_reason: string | null; instructor_id: string; student_id: string; notes: string | null;
      student_name: string; student_phone: string | null; student_email: string | null; current_level_id: string | null;
      level_name: string | null; level_position: number | null; instructor_name: string; vehicle: string | null; now: Date;
      pickup_address: string | null; pickup_lat: number | null; pickup_lng: number | null; pickup_source: string | null; dropoff_address: string | null; dropoff_source: string | null; travel_minutes_before: number | null;
    }>(
      tx,
      `SELECT l.*, s.first_name || ' ' || s.last_name AS student_name, s.phone AS student_phone, s.email AS student_email,
              s.current_level_id, COALESCE(ld.name_translations->>$2, ld.name) AS level_name, ld.position AS level_position,
              i.first_name || ' ' || i.last_name AS instructor_name,
              CASE WHEN v.id IS NULL THEN NULL ELSE v.brand || ' ' || v.model || ' (' || v.registration_number || ')' END AS vehicle,
              now() AS now
         FROM lessons l JOIN students s ON s.id = l.student_id JOIN instructors i ON i.id = l.instructor_id
         LEFT JOIN vehicles v ON v.id = l.vehicle_id LEFT JOIN level_definitions ld ON ld.id = s.current_level_id
        WHERE l.id = $1`,
      [id, locale],
    );
    if (!lesson) return null;
    const ctx = await loadSchoolContext(tx, actor.schoolId);
    const levels = await many<{ id: string; name: string; position: number }>(tx, `SELECT id, COALESCE(name_translations->>$1, name) AS name, position FROM level_definitions ORDER BY position`, [locale]);
    // Skills of the current and next level, with the student's status.
    const skills = await many<{ id: string; name: string; level_name: string; status: string | null }>(
      tx,
      `SELECT sk.id, COALESCE(sk.name_translations->>$3, sk.name) AS name, COALESCE(ld.name_translations->>$3, ld.name) AS level_name, sp.status
         FROM skills sk JOIN level_definitions ld ON ld.id = sk.level_id
         LEFT JOIN student_skill_progress sp ON sp.skill_id = sk.id AND sp.student_id = $1
        WHERE sk.is_active AND ld.position BETWEEN COALESCE($2, 1) AND COALESCE($2, 1) + 1
        ORDER BY ld.position, sk.position`,
      [lesson.student_id, lesson.level_position, locale],
    );
    const feedback = await one<{ strengths: string | null; weaknesses: string | null; practice_items: string | null; next_focus: string | null; instructor_notes: string | null }>(
      tx,
      `SELECT strengths, weaknesses, practice_items, next_focus, instructor_notes FROM lesson_feedback WHERE lesson_id = $1`,
      [id],
    );
    const payment = await one<{ status: string; amount_cents: number; pay_token: string }>(tx, `SELECT status, amount_cents, pay_token FROM payments WHERE lesson_id = $1 ORDER BY created_at DESC LIMIT 1`, [id]);
    const topics = (await topicsForLessons(tx, [id], locale)).get(id) ?? { planned: [], covered: [] };
    const review = (await reviewsForLessons(tx, userPrincipal(actor), [id])).get(id) ?? null;
    return { lesson, ctx, levels, skills, feedback, payment, topics, review };
  });
  if (!d) notFound();
  const { lesson: l, ctx } = d;
  const isOwn = actor.instructorId === l.instructor_id;
  if (!isOwn && !can(actor.role, "lessons:write_all")) return <p>{t("instructor.lesson.otherInstructor")}</p>;

  const upcoming = ["scheduled", "confirmed"].includes(l.status);
  const openable = ["scheduled", "confirmed", "in_progress"].includes(l.status);
  const started = new Date(l.now) >= new Date(l.start_time);
  const hidden = <input type="hidden" name="lessonId" value={l.id} />;

  return (
    <div className="narrow">
      <p><Link href={can(actor.role, "lessons:write_all") ? "/admin/calendar" : "/instructor/calendar"}><span className="flip" style={{ display: "inline-block" }}>←</span> {t("instructor.lesson.calendarBack")}</Link></p>
      <div className="spread">
        <h1>{l.lesson_name ? `${l.lesson_name} · #${l.lesson_number}` : t("instructor.lesson.title", { number: l.lesson_number })}</h1>
        <StatusBadge value={l.status} t={t} />
      </div>
      <Flash searchParams={q} />

      {!["cancelled", "rescheduled", "completed", "no_show"].includes(l.status) && (
        <details className="card small" id="places">
          <summary>{t("instructor.places.change")}</summary>
          <form action={placesAction} style={{ marginTop: 8 }}>
            <input type="hidden" name="lessonId" value={l.id} />
            <div className="field"><label htmlFor="pickup">{t("student.places.meetAt")}</label><input id="pickup" name="pickup" defaultValue={l.pickup_address ?? ""} maxLength={200} /></div>
            <div className="field"><label htmlFor="dropoff">{t("student.places.endsAt")}</label><input id="dropoff" name="dropoff" defaultValue={l.dropoff_address ?? ""} maxLength={200} /></div>
            <button className="primary sm" type="submit">{t("common.save")}</button>
          </form>
        </details>
      )}

      <section className="card">
        <dl className="kv">
          <dt>{t("common.student")}</dt><dd><Link href={`/students/${l.student_id}`}>{l.student_name}</Link></dd>
          <dt>{t("instructor.lesson.studentLevel")}</dt><dd>{l.level_name ?? t("common.levelNotSet")}</dd>
          <dt>{t("common.date")}</dt><dd>{f.date(l.start_time)}</dd>
          <dt>{t("common.time")}</dt><dd className="num">{f.range(l.start_time, l.end_time)} ({durationMinutes(l.start_time, l.end_time)} {t("common.min")})</dd>
          <dt>{t("common.vehicle")}</dt><dd>{l.vehicle ?? t("common.noVehicle")}</dd>
          <dt>{t("common.instructor")}</dt><dd>{l.instructor_name}</dd>
          <dt>{t("student.places.meetAt")}</dt>
          <dd>
            {l.pickup_address ?? <span className="muted">{t("instructor.places.unknown")}</span>}
            {l.pickup_source === "previous_lesson" && <span className="muted small"> ({t("instructor.places.samePlace")})</span>}
            {l.pickup_lat !== null && l.pickup_lng !== null && <> · <a href={routeUrl({ lat: l.pickup_lat, lng: l.pickup_lng })} target="_blank" rel="noopener">{t("instructor.places.route")}</a></>}
            {l.travel_minutes_before ? <span className="muted small"> · {t("instructor.places.drive", { minutes: l.travel_minutes_before })}</span> : null}
          </dd>
          {l.dropoff_address && l.dropoff_address !== l.pickup_address && <><dt>{t("student.places.endsAt")}</dt><dd>{l.dropoff_address}</dd></>}
          <dt>{t("instructor.lesson.price")}</dt>
          <dd className="row" style={{ gap: 8 }}>
            <span>{f.money(l.price_cents, l.currency)}</span>
            {l.price_overridden && <span className="badge">{t("instructor.lesson.priceManual")}</span>}
            <StatusBadge value={l.payment_status} t={t} />
            {can(actor.role, "pricing:write") && !["cancelled", "rescheduled"].includes(l.status) && l.payment_status !== "paid" && (
              <button type="button" className="sm ghost" popoverTarget="price-pop" style={{ color: "var(--link)" }}>{t("instructor.lesson.editPrice")}</button>
            )}
          </dd>
          {l.student_phone && (<><dt>{t("common.phone")}</dt><dd><a dir="ltr" href={`tel:${l.student_phone}`}>{l.student_phone}</a></dd></>)}
          {l.cancellation_reason && (<><dt>{t("instructor.lesson.cancelled")}</dt><dd>{l.cancellation_reason}</dd></>)}
        </dl>
      </section>

      {upcoming && (
        <div className="row" style={{ marginBottom: 16 }}>
          {l.status === "scheduled" && <form action={confirmAction}>{hidden}<button>{t("instructor.lesson.confirm")}</button></form>}
          <form action={startAction}>{hidden}<button className="primary">{t("instructor.lesson.start")}</button></form>
          <Link className="btn" href={`/lessons/${l.id}/edit`}>{t("instructor.lesson.edit")}</Link>
        </div>
      )}

      {openable && started && (
        <form action={completeAction} className="card">
          {hidden}
          <h2>{t("instructor.lesson.complete")}</h2>
          <p className="muted small">{t("instructor.lesson.completeHint")}</p>
          <label className="switch" style={{ margin: "12px 0 16px" }}>
            <span>{t("instructor.lesson.requestPayment", { amount: f.money(l.price_cents, l.currency) })}</span>
            <input type="checkbox" name="paymentRequired" role="switch" defaultChecked={ctx.settings.auto_payment_request && l.price_cents > 0} />
          </label>
          <button className="primary block" type="submit">{t("instructor.lesson.complete")}</button>
        </form>
      )}

      <section className="card">
        <h2>{t("topics.planned")}</h2>
        {d.topics.covered.length > 0 && <p className="small"><span className="muted">{t("topics.covered")}: </span><TopicTags topics={d.topics.covered} /></p>}
        {d.topics.planned.length ? <TopicTags topics={d.topics.planned} /> : <p className="muted small" style={{ margin: 0 }}>{t("topics.none")}</p>}
        {upcoming && <p style={{ margin: "8px 0 0" }}><Link className="small" href={`/lessons/${l.id}/edit`}>{t("instructor.lesson.edit")}</Link></p>}
      </section>

      {d.review && (
        <section className="card">
          <div className="spread"><h2 style={{ margin: 0 }}>{t("review.studentReview")}</h2><Stars value={d.review.rating} /></div>
          {d.review.comment && <p style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>{d.review.comment}</p>}
        </section>
      )}

      {["completed", "in_progress"].includes(l.status) && (
        <section className="card">
          <div className="spread" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>{t("instructor.feedback.title")}</h2>
            <Link className="btn sm accent" href={`/instructor/feedback/${l.id}`}>
              {d.feedback?.strengths || d.feedback?.next_focus ? t("instructor.feedback.edit") : t("instructor.feedback.give")}
            </Link>
          </div>
          {d.feedback && (d.feedback.strengths || d.feedback.weaknesses || d.feedback.next_focus) ? (
            <div className="fb-grid">
              {d.feedback.strengths && <div className="fb-item good"><h3>{t("instructor.lesson.wentWell")}</h3><p>{d.feedback.strengths}</p></div>}
              {d.feedback.weaknesses && <div className="fb-item improve"><h3>{t("instructor.lesson.toImprove")}</h3><p>{d.feedback.weaknesses}</p></div>}
              {d.feedback.next_focus && <div className="fb-item focus"><h3>{t("instructor.lesson.nextFocus")}</h3><p>{d.feedback.next_focus}</p></div>}
            </div>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>{t("instructor.feedback.waiting")}</p>
          )}
        </section>
      )}

      {l.status === "completed" && (
        <section className="card">
          <h2>{t("instructor.lesson.payment")}</h2>
          {d.payment ? (
            <p>{f.money(d.payment.amount_cents, l.currency)} · <StatusBadge value={d.payment.status} t={t} /></p>
          ) : l.price_cents > 0 ? (
            <form action={requestPaymentAction}>{hidden}<button className="primary">{t("instructor.lesson.markRequired")}</button></form>
          ) : (
            <p className="muted">{t("instructor.lesson.noPaymentNeeded")}</p>
          )}
        </section>
      )}

      {upcoming && (
        <details className="card">
          <summary><strong>{t("instructor.lesson.cancelOrNoShow")}</strong></summary>
          <form action={cancelAction} style={{ marginTop: 12 }}>
            {hidden}
            <div className="field"><label htmlFor="reason">{t("instructor.lesson.cancelReason")}</label><input id="reason" name="reason" required /></div>
            {can(actor.role, "lessons:write_all") && ctx.settings.late_cancellation_fee_cents > 0 && (
              <label className="check" style={{ marginBottom: 8 }}><input type="checkbox" name="waiveFee" /> {t("instructor.lesson.waiveFee")}</label>
            )}
            <button className="danger">{t("instructor.lesson.cancelLesson")}</button>
          </form>
          {started && (
            <form action={noShowAction} style={{ marginTop: 16 }}>
              {hidden}
              <label className="check" style={{ marginBottom: 8 }}><input type="checkbox" name="charge" defaultChecked /> {t("instructor.lesson.chargeLesson")}</label>
              <button className="danger">{t("instructor.lesson.noShow")}</button>
            </form>
          )}
        </details>
      )}
      {can(actor.role, "pricing:write") && (
        <div id="price-pop" popover="auto" className="sheet-pop">
          <div className="grab" />
          <form action={setPriceAction}>
            {hidden}
            <h2>{t("instructor.lesson.editPrice")}</h2>
            <p className="muted small">{t("instructor.lesson.priceHint")}</p>
            <div className="field">
              <label htmlFor="price">{t("instructor.lesson.newPrice", { currency: l.currency })}</label>
              <input id="price" name="price" type="number" inputMode="decimal" step="0.01" min="0" required defaultValue={(l.price_cents / 100).toFixed(2)} />
            </div>
            <div className="field">
              <label htmlFor="priceReason">{t("instructor.lesson.priceReason")}</label>
              <input id="priceReason" name="reason" maxLength={200} />
            </div>
            <div className="actions">
              <button type="submit" className="primary">{t("common.save")}</button>
              <button type="button" className="ghost" popoverTarget="price-pop" popoverTargetAction="hide">{t("common.cancel")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
