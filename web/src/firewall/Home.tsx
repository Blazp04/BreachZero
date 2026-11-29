/**
 * The firewall's home: what it is, the drill that shows it working, the drills that have run,
 * and, when the app is attached to a deployment, that deployment as it stands.
 */
import { ArrowUpRight, Play } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ErrorNote, PageHeader, SectionTitle, Skeleton, cx } from "../components/ui";
import { api, useApi } from "../lib/api";
import { between, duration, exactTime, relTime } from "../lib/format";
import { LivePanel, NotAttached } from "./Live";
import { DISPLAY, TILE } from "./parts";
import type { DrillSession, FirewallStatus } from "./types";

/* ------------------------------------------------------------------ what it is */
const POINTS: { title: string; text: string }[] = [
  { title: "The guard runs inside the contract", text: "Limits, a reentrancy lock and invariants are checked on-chain, in the same transaction as the call. No server is asked." },
  { title: "BreachZero can delay or block, not move or freeze", text: "Its services can refuse to sign, cancel a held exit once, or pause one group of functions for a bounded time. After its delay anyone can release a hold, and a pause ends by itself." },
  { title: "Most traffic never touches BreachZero", text: "A call under the size threshold passes with no signature. Only large and administrative calls ask for one." },
];

const TERMS: { term: string; means: string }[] = [
  { term: "Attestation", means: "a short-lived signature that lets one account make one exact call." },
  { term: "Hold", means: "a large exit that waits in the contract until a delay has passed." },
  { term: "Scope", means: "a named group of functions, such as withdrawals, that can be paused on its own." },
];

function About({ status }: { status: FirewallStatus | null }) {
  return (
    <section className={cx(TILE, "px-6 py-6 sm:px-7")}>
      <p className="max-w-[820px] text-[15px] leading-relaxed text-ink-2">
        The firewall is a guard compiled into the protected contract, with three BreachZero services around it. The guard checks every guarded call on-chain. The services look at what the guard cannot see from inside one transaction, and what they may do is deliberately small.
      </p>
      <div className="mt-5 grid grid-cols-1 gap-x-7 gap-y-4 md:grid-cols-3">
        {POINTS.map((p, i) => (
          <div key={p.title} className="border-t-2 border-ink pt-3">
            <div className="font-mono text-[11px] text-faint">{String(i + 1).padStart(2, "0")}</div>
            <h2 className={cx(DISPLAY, "mt-1 text-[18px] leading-[1.2] tracking-[-0.02em]")}>{p.title}</h2>
            <p className="mt-1.5 text-[13px] leading-snug text-ink-2">{p.text}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-7 mb-1 text-[14px] font-semibold">The five layers</h2>
      {!status ? <Skeleton className="h-[190px]" /> : (
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead>
              <tr>
                <th className="label-micro w-9 py-2 text-left font-normal" />
                <th className="label-micro w-[190px] py-2 pr-4 text-left font-normal">Layer</th>
                <th className="label-micro py-2 pr-4 text-left font-normal">Where it runs</th>
                <th className="label-micro py-2 text-left font-normal">How it fails</th>
              </tr>
            </thead>
            <tbody>
              {status.layers.map((l) => (
                <tr key={l.layer} className="border-t border-line align-top">
                  <td className="py-2.5"><span className="flex size-[22px] items-center justify-center rounded-[7px] bg-ink font-mono text-[11.5px] font-semibold text-on-ink">{l.layer}</span></td>
                  <td className="py-2.5 pr-4 font-semibold">{l.name}</td>
                  <td className="py-2.5 pr-4 text-ink-2">{l.where}</td>
                  <td className="py-2.5 text-ink-2">{l.fails}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <dl className="mt-4 grid grid-cols-1 gap-x-7 gap-y-1.5 border-t border-line pt-3.5 text-[12.5px] leading-snug md:grid-cols-3">
        {TERMS.map((t) => (
          <div key={t.term}>
            <dt className="inline font-semibold text-ink">{t.term}: </dt>
            <dd className="inline text-muted">{t.means}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ------------------------------------------------------------------ the drill */
function DrillCall({ status, onStart, busy, error }: { status: FirewallStatus | null; onStart: () => void; busy: boolean; error: string | null }) {
  const running = status?.drill.running ?? null;
  const blocked = status && !status.drill.available ? (status.drill.reason ?? "The drill cannot run on this server.") : null;
  return (
    <section className="rounded-(--radius-card) bg-ink p-7 text-on-ink">
      <div>
        <h2 className={cx(DISPLAY, "text-[30px] leading-[1.05]")}>The drill</h2>
        <p className="mt-2.5 max-w-[520px] text-[13.5px] leading-relaxed text-on-ink/65">
          The drill starts a private local chain and deploys each vulnerable demo contract twice: once as written, once with the guard. It then plays about 40 steps of real transactions, attacks and ordinary use alike, and reports what the chain did with each. It takes about a minute.
        </p>
      </div>
      <div className="mt-6">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button" onClick={onStart} disabled={busy || !!running || !!blocked || !status}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-on-brand transition-colors hover:bg-brand-strong disabled:opacity-40"
          >
            <Play size={13} fill="currentColor" /> {busy ? "Starting" : "Run the drill"}
          </button>
          {running && (
            <Link to={`/firewall/${running}`} className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-on-ink underline decoration-on-ink/40 underline-offset-4 hover:decoration-on-ink">
              Watch the one that is running <ArrowUpRight size={15} />
            </Link>
          )}
        </div>
        {running && <p className="mt-2.5 text-[12.5px] text-on-ink/65">A drill is running. Only one runs at a time.</p>}
        {blocked && <p className="mt-2.5 text-[12.5px] text-on-ink/80"><span className="font-semibold">Cannot run here:</span> {blocked}</p>}
        {error && <p className="mt-2.5 text-[12.5px] font-medium text-on-ink" role="alert">Could not start: {error}</p>}
      </div>
    </section>
  );
}

function LiveBars() {
  return (
    <span className="flex h-4 items-end gap-[3px]" aria-hidden>
      {[0, 0.2, 0.4].map((d) => <span key={d} className="h-full w-[3px] origin-bottom animate-bars rounded-full bg-brand" style={{ animationDelay: `${d}s` }} />)}
    </span>
  );
}

/** Steps that did not go as expected. A drill stopped early has none just for being stopped. */
const missed = (s: DrillSession) => (s.steps_total ?? 0) - (s.steps_passed ?? 0);

function outcome(s: DrillSession): { text: string; tone: string } {
  if (s.status === "running") return { text: "Running now", tone: "text-ink" };
  if (s.status === "failed") return { text: s.error ? `Did not finish: ${s.error}` : "Did not finish", tone: "text-bad" };
  const failed = missed(s);
  if (failed > 0) return { text: `${failed} ${failed === 1 ? "step" : "steps"} not as expected`, tone: "text-bad" };
  if (s.stopped) return { text: "Stopped early, no step failed", tone: "text-warn" };
  return { text: "Every step went as expected", tone: "text-ink" };
}

/** Past drills, newest first. The block in front is steps as expected out of steps run. */
function Sessions({ sessions }: { sessions: DrillSession[] }) {
  return (
    <ul className="scroll-thin -mx-2 max-h-[420px] overflow-y-auto">
      {sessions.map((s) => {
        const o = outcome(s);
        const clean = s.status === "finished" && s.ok === true && !s.stopped;
        const took = between(s.started_at, s.finished_at);
        return (
          <li key={s.id}>
            <Link to={`/firewall/${s.id}`} className="flex items-center gap-3 rounded-[14px] px-2 py-2 transition-colors hover:bg-sunken">
              <span
                className={cx("flex h-10 w-[58px] shrink-0 items-center justify-center rounded-[10px] font-display text-[16px] font-bold tracking-[-0.04em] tabular-nums", clean ? "bg-brand text-on-brand" : s.status === "failed" || missed(s) > 0 ? "bg-bad text-on-status" : "bg-ink text-on-ink")}
                title={s.steps_total != null ? `${s.steps_passed} of ${s.steps_total} steps went as expected` : undefined}
              >
                {s.status === "running" ? <LiveBars /> : s.steps_total == null ? "–" : <>{s.steps_passed}<span className="text-[11.5px] tracking-normal">/{s.steps_total}</span></>}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cx("block truncate text-[13px] font-semibold", o.tone)} title={o.text}>{o.text}</span>
                <span className="block truncate text-[12px] text-muted" title={exactTime(s.started_at)}>
                  {relTime(s.started_at)}{took != null && s.status !== "running" ? ` · took ${duration(took)}` : ""}
                </span>
              </span>
              <ArrowUpRight size={15} className="shrink-0 text-faint" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------ page */
export function Home() {
  const nav = useNavigate();
  const status = useApi<FirewallStatus>("/api/firewall/status", 4000);
  const sessions = useApi<DrillSession[]>("/api/firewall/sessions", 4000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ id: string }>("/api/firewall/drill");
      nav(`/firewall/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      status.reload();
    } finally {
      setBusy(false);
    }
  }

  const st = status.data;
  return (
    <div>
      <PageHeader eyebrow="Workspace" title="Firewall" sub="A guard inside the contract, and three services that can delay or block a call but cannot move or freeze funds." />
      {status.error && !st && <div className="mb-5"><ErrorNote>The firewall's status could not be loaded: {status.error}</ErrorNote></div>}

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
        <About status={st} />
        <div className="flex min-w-0 flex-col gap-3">
          <DrillCall status={st} onStart={start} busy={busy} error={error} />
          <section className={cx(TILE, "px-6 py-5")}>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 className="text-[14px] font-semibold">Past drills</h2>
              {!!sessions.data?.length && <span className="text-[11.5px] text-muted">open one to replay it</span>}
            </div>
            {sessions.error && !sessions.data && <ErrorNote>The drills could not be loaded: {sessions.error}</ErrorNote>}
            {!sessions.data && !sessions.error && <Skeleton className="h-10" />}
            {sessions.data && sessions.data.length === 0 && (
              <p className="text-[13px] leading-snug text-muted">None yet. A drill leaves a recording here: every step, every transaction and what the chain did with it.</p>
            )}
            {sessions.data && sessions.data.length > 0 && <Sessions sessions={sessions.data} />}
          </section>
        </div>
      </div>

      <div className="mt-9">
        <SectionTitle aside={st?.attached ? "Read from the chain every few seconds" : undefined}>Live deployment</SectionTitle>
        {!st ? (status.error ? null : <Skeleton className="h-28 rounded-(--radius-card)" />) : st.attached ? <LivePanel onStatusChanged={status.reload} /> : <NotAttached status={st} onRetry={status.reload} />}
      </div>
    </div>
  );
}
