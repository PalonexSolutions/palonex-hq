"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { adminRequest } from "./client";
import { dateTime } from "./view";
import {
  activityActors, activityCategories, activityFilters, activityLabels, activityOutcomes, activitySources,
  type AccountOperations, type ActivityDetail, type ActivityFilters, type ActivityPage,
} from "./account-activity";

const fields = [
  ["category", "Category", activityCategories], ["outcome", "Outcome", activityOutcomes],
  ["actor", "Actor type", activityActors], ["source", "Source", activitySources],
] as const;
const queueStates: Record<string, string> = {
  provider_accepted: "Accepted by provider", queued: "Queued", failed: "Failed", cancelled: "Cancelled",
  closed: "Closed or consumed", expired: "Expired", leased: "Claimed by worker", retry_pending: "Retry pending",
};
const api = "/api/admin/accounts";

export function AccountActivity({ id, canInspect, canViewQueue }: { id: string; canInspect: boolean; canViewQueue: boolean }) {
  const [page, setPage] = useState<ActivityPage>({ events: [], nextCursor: null });
  const [filters, setFilters] = useState<ActivityFilters>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ActivityDetail>();
  const [operations, setOperations] = useState<AccountOperations>();
  const [auxiliary, setAuxiliary] = useState<"detail" | "queue">();
  const [auxiliaryError, setAuxiliaryError] = useState("");
  const [inspectedKey, setInspectedKey] = useState<string>();
  const requestInFlight = useRef(false);
  const auxiliaryInFlight = useRef(false);
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const detailTrigger = useRef<HTMLButtonElement>(null);

  const load = useCallback(async (next: ActivityFilters, cursor?: string) => {
    if (requestInFlight.current || auxiliaryInFlight.current) return;
    requestInFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await adminRequest<ActivityPage>(api, "POST", { action: "activity", id, filters: next, cursor });
      setPage(previous => cursor ? { ...result, events: [...previous.events, ...result.events] } : result);
      setFilters(next);
      setLoaded(true);
      if (!cursor) setSelected(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Activity is unavailable.");
    } finally {
      requestInFlight.current = false;
      setBusy(false);
    }
  }, [id]);

  useEffect(() => {
    let current = true;
    queueMicrotask(() => { if (current) void load({}); });
    return () => { current = false; };
  }, [load]);
  useEffect(() => { if (selected) detailsHeading.current?.focus(); }, [selected]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => value !== ""));
    const parsed = activityFilters.safeParse(raw);
    if (!parsed.success) {
      setError("Use both dates for a range of up to 366 calendar days, or leave both blank.");
      return;
    }
    void load(parsed.data);
  }

  async function inspect(key: string, trigger: HTMLButtonElement) {
    if (auxiliaryInFlight.current || requestInFlight.current) return;
    auxiliaryInFlight.current = true;
    detailTrigger.current = trigger;
    setInspectedKey(key);
    setAuxiliary("detail");
    setAuxiliaryError("");
    setSelected(undefined);
    try { setSelected(await adminRequest<ActivityDetail>(api, "POST", { action: "activity_detail", id, key })); }
    catch (failure) { setAuxiliaryError(failure instanceof Error ? failure.message : "Event details are unavailable."); }
    finally { auxiliaryInFlight.current = false; setAuxiliary(undefined); }
  }

  async function loadQueue() {
    if (auxiliaryInFlight.current || requestInFlight.current) return;
    auxiliaryInFlight.current = true;
    setAuxiliary("queue");
    setAuxiliaryError("");
    try { setOperations(await adminRequest<AccountOperations>(api, "POST", { action: "notification_status", id })); }
    catch (failure) { setAuxiliaryError(failure instanceof Error ? failure.message : "Queue status is unavailable."); }
    finally { auxiliaryInFlight.current = false; setAuxiliary(undefined); }
  }

  return <section className="card admin-section" aria-labelledby="account-activity">
    <h2 id="account-activity">Activity</h2>
    <form className="admin-form" ref={form} onSubmit={submit} aria-label="Activity filters">
      <div className="admin-filters">
        {fields.map(([name, label, choices]) => <label key={name}>{label}
          <select name={name}><option value="">All</option>
            {choices.map(choice => <option key={choice} value={choice}>{activityLabels[choice]}</option>)}
          </select>
        </label>)}
        <label>From date (UTC)<input name="from" type="date" /></label>
        <label>To date (UTC)<input name="to" type="date" /></label>
        <label>Search event descriptions<input name="search" type="search" maxLength={80} /></label>
      </div>
      <div className="admin-actions">
        <button className="button primary" type="submit" disabled={busy || Boolean(auxiliary)}>Apply filters</button>
        <button className="button" type="button" disabled={busy || Boolean(auxiliary)} onClick={() => { form.current?.reset(); void load({}); }}>Clear filters</button>
      </div>
    </form>
    {Object.keys(filters).length > 0 && <p>Active filters {Object.entries(filters).map(([key, value]) =>
      `${fields.find(([name]) => name === key)?.[1] ?? key} — ${activityLabels[value] ?? value}`).join(" · ")}</p>}
    {error && <p className="admin-error" role="alert">{error}</p>}
    <p role="status">{busy ? "Loading account activity…" : loaded ? `${page.events.length} events shown.` : ""}</p>
    <div aria-busy={busy}>
      {loaded && !page.events.length && <p>No recorded events match these filters.</p>}
      {Boolean(page.events.length) && <ol className="admin-rows">{page.events.map(event => <li key={event.key}>
        <div>
          <strong>{event.title}</strong><p>{event.description}</p>
          <p>{activityLabels[event.category]} · {activityLabels[event.outcome]} · {activityLabels[event.actor]} ·{" "}
            <time dateTime={event.at}>{dateTime(event.at)}</time></p>
        </div>
        {canInspect && <button type="button" className="button" disabled={busy || Boolean(auxiliary)}
          aria-label={`Inspect ${event.title}`} onClick={e => void inspect(event.key, e.currentTarget)}>
          {auxiliary === "detail" && inspectedKey === event.key ? "Loading…" : "Details"}
        </button>}
      </li>)}</ol>}
      {page.nextCursor && <button className="button" type="button" disabled={busy || Boolean(auxiliary)}
        onClick={() => void load(filters, page.nextCursor ?? undefined)}>Load more activity</button>}
    </div>
    {selected && <section aria-labelledby="activity-details">
      <h3 id="activity-details" ref={detailsHeading} tabIndex={-1}>{selected.title} details</h3>
      <dl className="admin-details">
        <dt>Source</dt><dd>{activityLabels[selected.source]}</dd>
        <dt>Timestamp</dt><dd><time dateTime={selected.at}>{dateTime(selected.at)}</time></dd>
        <dt>Outcome</dt><dd>{activityLabels[selected.outcome]}</dd>
        <dt>Actor</dt><dd>{activityLabels[selected.actor]}{selected.actorReference && ` · ${selected.actorReference}`}</dd>
        <dt>Reason</dt><dd>{selected.reason ?? "Unavailable"}</dd>
        <dt>Request ID</dt><dd>{selected.requestId ?? "Unavailable"}</dd>
        {selected.affectedSessions !== null && <><dt>Affected sessions</dt><dd>{selected.affectedSessions}</dd></>}
      </dl>
      <button className="button" type="button" onClick={() => { setSelected(undefined); detailTrigger.current?.focus(); }}>Close event details</button>
    </section>}
    {canViewQueue && <section aria-labelledby="activity-queue">
      <h3 id="activity-queue">Identity mail status</h3>
      <p>Provider acceptance records submission. Inbox delivery is unverified.</p>
      <button className="button" type="button" disabled={busy || Boolean(auxiliary)} onClick={() => void loadQueue()}>
        {auxiliary === "queue" ? "Loading…" : operations ? "Refresh mail status" : "View mail status"}
      </button>
      {operations && <div aria-live="polite">
        <p>Checked <time dateTime={operations.asOf}>{dateTime(operations.asOf)}</time></p>
        {operations.mail.length ? <ul className="admin-rows">{operations.mail.map((job, index) => <li key={index}>
          <div><strong>{job.purpose.replaceAll("_", " ")}</strong><p>{queueStates[job.state]} · {job.attempts} claims</p>
            <p>Expires <time dateTime={job.expiresAt}>{dateTime(job.expiresAt)}</time></p>
            {job.providerAcceptedAt && <p>Accepted <time dateTime={job.providerAcceptedAt}>{dateTime(job.providerAcceptedAt)}</time></p>}</div>
        </li>)}</ul> : <p>No identity mail records.</p>}
      </div>}
    </section>}
    {auxiliaryError && <p role="alert" className="admin-error">{auxiliaryError}</p>}
  </section>;
}
