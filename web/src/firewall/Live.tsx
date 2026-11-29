/**
 * The deployment the app is attached to, as the chain has it right now: each guard's limits and
 * how much of them is in use, paused scopes, pending holds, and what the three services have
 * decided lately. The switches turn a service off, which is how the demo shows that the
 * contract keeps working without BreachZero. Times left are chain time, read from the latest block.
 */
import { Eye, Gavel, Pause, ScanSearch } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Card, ErrorNote, Pill, Skeleton, cx } from "../components/ui";
import { api, useApi } from "../lib/api";
import { relTime, shortAddr, titleCase } from "../lib/format";
import { bps, codeText, errorTitle, eth, ethExact, share, span, wei } from "./format";
import { DISPLAY, Meter, Micro, Switch, TILE, Tick, Who } from "./parts";
import type { CapUsage, Decision, DecisionsState, FirewallStatus, GuardState, GuardianAction, Hold, HoldsState, LiveState, PausesState, ServiceName, ServiceState } from "./types";

const ago = (t: number) => relTime(new Date(t * 1000).toISOString());

/* ------------------------------------------------------------------ not attached */
export function NotAttached({ status, onRetry }: { status: FirewallStatus; onRetry: () => void }) {
  const [busy, setBusy] = useState(false);
  async function retry() {
    setBusy(true);
    try {
      await api.post("/api/firewall/live/attach");
    } catch {
      /* the status below says what is wrong */
    } finally {
      setBusy(false);
      onRetry();
    }
  }
  return (
    <Card className="px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[420px]">
          <div className="flex items-center gap-2.5">
            <span className="text-[14px] font-semibold">{status.attaching ? "Attaching to the deployment" : "No live deployment is attached"}</span>
            {status.attaching ? <Pill tone="live" pulse>Attaching</Pill> : <Pill>Optional</Pill>}
          </div>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
            The drill does not need one: every drill starts its own chain. Attach a deployment to watch guards on a chain that keeps running, with their limits, holds and pauses, and to switch the services off and on yourself.
          </p>
          {status.reason && !status.attaching && <p className="mt-2 text-[12.5px] text-ink-2 wrap-anywhere"><span className="font-semibold">Right now:</span> {status.reason}</p>}
        </div>
        {status.manifest && !status.attaching && <Button size="sm" onClick={retry} disabled={busy}>{busy ? "Trying" : "Try again"}</Button>}
      </div>
      <ol className="mt-4 space-y-2 border-t border-line pt-4 text-[13px] text-ink-2">
        <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-mono text-[11.5px] text-faint">1</span>
          <span>Start a private demo chain. It prints where it wrote its manifest.</span>
          <code className="rounded-[6px] bg-ink px-2 py-0.5 font-mono text-[11.5px] text-on-ink">breachzero firewall dev-chain</code>
        </li>
        <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-mono text-[11.5px] text-faint">2</span>
          <span>Start the app with the manifest's path in</span>
          <code className="rounded-[6px] bg-ink px-2 py-0.5 font-mono text-[11.5px] break-all text-on-ink">{status.manifest_env}</code>
        </li>
      </ol>
    </Card>
  );
}

/* ------------------------------------------------------------------ services */
const SERVICES: { name: ServiceName; label: string; layer: number; icon: ReactNode; does: string; off: (attest: string) => string }[] = [
  {
    name: "screener", label: "Screener", layer: 3, icon: <ScanSearch size={15} />,
    does: "Simulates a large or administrative call and signs an attestation when the outcome is clean.",
    off: (attest) => `no attestation can be had, so a call of ${attest} or more reverts. Smaller calls need none, and a hold still lets a large exit out.`,
  },
  {
    name: "verdicts", label: "Verdict service", layer: 4, icon: <Gavel size={15} />,
    does: "Rules on each hold: releases it early, or cancels it once.",
    off: () => "holds get no verdict. They wait out their delay and then anyone can pay them out.",
  },
  {
    name: "guardian", label: "Guardian", layer: 5, icon: <Pause size={15} />,
    does: "Pauses one scope for a bounded time when the monitor sees a drain.",
    off: () => "alerts are still raised and nothing is paused. The on-chain limits are what is left to stop a drain.",
  },
];

function counts(name: ServiceName, st: ServiceState): string | null {
  if (name === "screener" && st.decisions) return `${st.decisions.approve} approved, ${st.decisions.decline} declined`;
  if (name === "verdicts" && st.verdicts) return `${st.verdicts.approve} approved, ${st.verdicts.cancel} cancelled, ${st.verdicts.leave} left alone`;
  if (name === "guardian" && st.pauses !== undefined) return `${st.pauses} ${st.pauses === 1 ? "pause" : "pauses"}, ${st.watched ?? 0} on watch`;
  return null;
}

function ServiceSwitches({ live, onChanged }: { live: LiveState; onChanged: () => void }) {
  const [busy, setBusy] = useState<ServiceName | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attest = eth(live.guards[0]?.config.attestThreshold as string | undefined);

  async function set(name: ServiceName, on: boolean) {
    setBusy(name);
    setError(null);
    try {
      await api.post("/api/firewall/live/services", { [name]: on });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
      onChanged();
    }
  }

  return (
    <div>
      {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {SERVICES.map((sv) => {
          const st = live.services[sv.name];
          const on = st.available && st.enabled;
          return (
            <div key={sv.name} className={cx(TILE, "flex flex-col px-5 py-4")}>
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className={cx("flex size-8 shrink-0 items-center justify-center rounded-full border", on ? "border-ink bg-ink text-on-ink" : "border-line-strong bg-surface text-muted")}>{sv.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px] leading-[1.2] font-semibold">{sv.label}</span>
                    <span className="label-micro block">Layer {sv.layer}</span>
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className={cx("text-[12.5px] font-semibold", on ? "text-ink" : "text-muted")}>{!st.available ? "Unavailable" : on ? "On" : "Off"}</span>
                  <Switch checked={on} disabled={!st.available || busy === sv.name} onChange={(next) => set(sv.name, next)} label={`${sv.label}: switch ${on ? "off" : "on"}`} />
                </span>
              </div>
              <p className="mt-3 text-[12.5px] leading-snug text-ink-2">{sv.does}</p>
              <p className={cx("mt-1.5 text-[12.5px] leading-snug", on ? "text-muted" : "text-ink")}>
                <span className="font-semibold">{on ? "Switch it off to show: " : "Off now: "}</span>
                {sv.off(attest)}
              </p>
              {!st.available && st.error && <p className="mt-1.5 text-[12.5px] text-bad wrap-anywhere">Not available: {st.error}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-[11.5px] text-muted">
                {counts(sv.name, st) && <span className="font-mono">{counts(sv.name, st)}</span>}
                {st.mode === "propose" && <span title="On a chain that is not a local sandbox the service reports the call it would make and sends nothing.">proposes only</span>}
                {st.last_error && <span className="text-bad" title={st.last_error}>last error: {st.last_error.slice(0, 60)}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ one guard */
function CapRow({ label, hint, cap }: { label: string; hint: string; cap: CapUsage }) {
  const used = share(cap.used_wei, cap.cap_wei);
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[12.5px]">
        <span className="font-medium whitespace-nowrap">{label}</span>
        <span className="font-mono whitespace-nowrap tabular-nums" title={`${ethExact(cap.used_wei)} of ${ethExact(cap.cap_wei)}`}>
          <span className={cx("font-semibold", used >= 0.8 && "text-bad")}>{eth(cap.used_wei, 2).replace(" ETH", "")}</span>
          <span className="text-muted"> of {eth(cap.cap_wei, 2)}</span>
        </span>
      </div>
      <div className="mt-1"><Meter value={used} label={`${label}: ${Math.round(used * 100)}% of the cap in use`} /></div>
      <div className="mt-1 text-[11.5px] text-muted">{hint}</div>
    </div>
  );
}

const VERDICT_WORD: Record<string, string> = { approve: "approved", cancel: "cancelled", leave: "left alone" };

function HoldRow({ h, nameOf }: { h: Hold; nameOf: (a: string) => string | null }) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-t border-line py-2 text-[12.5px] first:border-0">
      <span className="font-mono text-[11.5px] text-muted">hold {h.hold_id}</span>
      <span className="font-semibold tabular-nums" title={ethExact(h.amount_wei)}>{eth(h.amount_wei)}</span>
      <span className="text-muted">for <Who name={h.account_name ?? nameOf(h.account)} address={h.account} className="text-ink-2" /></span>
      {h.forced && <span className="rounded-[5px] bg-sunken px-1.5 text-[11px] leading-[18px] font-medium text-muted" title="A verdict cancelled an earlier hold of this account, so this one waits longer and only the account itself can cancel it.">forced</span>}
      <span className="ml-auto text-right">
        <span className="font-medium">{h.releasable ? "Delay passed: anyone can pay it out" : `${span(h.seconds_left)} left`}</span>
        <span className="text-muted"> · {h.verdict ? `verdict: ${VERDICT_WORD[h.verdict] ?? h.verdict}` : "no verdict yet"}</span>
      </span>
    </li>
  );
}

function GuardCard({ g, now, block, pending, nameOf }: { g: GuardState; now: number; block: number; pending: Hold[]; nameOf: (a: string) => string | null }) {
  const c = g.config;
  const num = (k: string) => Number(c[k] ?? 0);
  return (
    <section className={cx(TILE, "px-6 py-5")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h3 className={cx(DISPLAY, "truncate text-[20px] tracking-[-0.02em]")}>{g.name}</h3>
          <span className="font-mono text-[11.5px] text-muted" title={g.address}>{shortAddr(g.address, 8, 6)}</span>
          {c.enabled === false && <Pill tone="bad">Guard disabled</Pill>}
        </div>
        <div className="text-[12.5px] text-muted">
          holds <span className="font-mono font-semibold text-ink tabular-nums" title={ethExact(g.guarded_assets_wei)}>{eth(g.guarded_assets_wei)}</span>
        </div>
      </div>

      <Micro className="mt-4 mb-2">Outflow caps, in use right now</Micro>
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
        <CapRow label="One transaction" cap={g.caps.tx} hint={`${bps(num("txCapBps"))} of the base. Counted inside a transaction, so it reads 0 between them.`} />
        <CapRow label="One block" cap={g.caps.block} hint={`${bps(num("blockCapBps"))} of the base. ${g.caps.block.resets_at > block ? `Resets at block ${g.caps.block.resets_at}.` : "Resets with the next block."}`} />
        <CapRow label={`One window of ${span(num("windowSeconds"))}`} cap={g.caps.window} hint={`${bps(num("windowCapBps"))} of the base. ${g.caps.window.resets_at > now && g.caps.window.resets_at - now < num("windowSeconds") ? `This window ends in ${span(g.caps.window.resets_at - now)}.` : `A window lasts ${span(num("windowSeconds"))} from the guarded call that opens it.`}`} />
      </div>
      <p className="mt-2 max-w-[86ch] text-[11.5px] leading-[1.5] text-muted">
        The base is what the contract held when the current window opened, less what has gone into holds since. Nothing deposited
        during a window raises a cap. Each cap is at least {eth(c.capFloor as string)}{wei(c.capCeiling as string | number | undefined) > 0n ? ` and at most ${eth(c.capCeiling as string)}` : ""}.
        What an account put in during this window it can take back out uncounted.
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-line pt-3 text-[12.5px] sm:grid-cols-4">
        <Limit label="Attestation from" value={eth(c.attestThreshold as string)} hint="A transaction that moves this much or more needs a signed attestation: a short-lived permission for that one call. An account that put this much in during a block cannot take assets out in the same block." />
        <Limit label="Hold from" value={eth(c.holdThreshold as string)} hint="An exit this large cannot leave at once. It waits in the contract as a hold." />
        <Limit label="Hold delay" value={`${span(num("holdDelay"))}, forced ${span(num("forcedHoldDelay"))}`} hint="After the delay anyone can pay a hold out, and the account can take its own hold back at any time. After a verdict cancelled a hold, the account's next one is forced: it waits longer and no verdict can cancel it." />
        <Limit label="Longest pause" value={`${span(num("maxPauseDuration"))}, then ${span(num("pauseCooldown"))} off`} hint="A pause covers one scope and ends by itself. The contract refuses another one until the cooldown has passed." />
      </dl>

      <Micro className="mt-4 mb-2">Scopes</Micro>
      <ul className="flex flex-wrap gap-2">
        {g.scopes.map((sc) => (
          <li key={sc.name} className={cx("flex items-center gap-2 rounded-[10px] border px-2.5 py-1.5 text-[12.5px]", sc.paused ? "border-warn-line bg-warn-soft" : "border-line")}>
            <code className="font-mono text-[12px] font-semibold">{sc.name}</code>
            {sc.paused ? (
              <span className="inline-flex items-center gap-1 font-semibold text-warn"><Pause size={11} fill="currentColor" /> paused, {span(sc.paused_until - now)} left</span>
            ) : sc.cooling_down ? (
              <span className="text-muted" title="The contract refuses a new pause of this scope until the cooldown has passed.">open · no new pause for {span(sc.pause_available_at - now)}</span>
            ) : (
              <span className="text-muted">open</span>
            )}
          </li>
        ))}
      </ul>

      <Micro className="mt-4 mb-1">Pending holds{wei(g.holds.pending_total_wei) > 0n ? ` · ${eth(g.holds.pending_total_wei)} waiting` : ""}</Micro>
      {pending.length === 0 ? <p className="text-[12.5px] text-muted">None. {g.holds.count > 0 ? `${g.holds.count} opened so far, all settled.` : "No hold has been opened on this guard."}</p> : (
        <ul>{pending.map((h) => <HoldRow key={h.hold_id} h={h} nameOf={nameOf} />)}</ul>
      )}
    </section>
  );
}

function Limit({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div title={hint}>
      <dt className="text-[11.5px] text-muted">{label}</dt>
      <dd className="mt-0.5 font-mono text-[12.5px] font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ recent activity */
function DecisionRow({ d, nameOf }: { d: Decision; nameOf: (a: string) => string | null }) {
  const revert = d.simulation?.revert;
  return (
    <li className="border-t border-line py-2 first:border-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px]">
        <Tick ok={d.decision === "approve"} yes="Approved" no={d.route === "hold" ? "Declined: use a hold" : "Declined"} />
        <code className="font-mono text-[12px]">{d.function ?? d.selector}</code>
        <span className="text-muted">for <Who name={nameOf(d.account)} address={d.account} className="text-ink-2" /></span>
        <span className="ml-auto font-mono text-[11.5px] whitespace-nowrap text-muted tabular-nums">{d.latency_ms} ms · {ago(d.t)}</span>
      </div>
      {(d.reasons.length > 0 || revert) && (
        <div className="mt-0.5 truncate text-[11.5px] text-muted" title={d.reasons.map((r) => `${codeText(r.code)}: ${r.detail}`).join("\n")}>
          {revert && <>simulation reverted with <span className="font-mono text-ink-2">{errorTitle(revert)}</span>{d.reasons.length > 0 && " · "}</>}
          {d.reasons.filter((r) => r.code !== "simulation_reverted").map((r) => codeText(r.code)).join(", ")}
        </div>
      )}
    </li>
  );
}

function ActionRow({ a }: { a: GuardianAction }) {
  const paused = a.action === "pause";
  return (
    <li className="border-t border-line py-2 first:border-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px]">
        <span className={cx("inline-flex items-center gap-1.5 font-semibold whitespace-nowrap", paused ? "text-ink" : "text-muted")}>
          {paused ? <Pause size={12} fill="currentColor" /> : <Eye size={13} />}
          {paused ? `Paused ${a.scope} for ${span(a.duration)}` : a.action === "watch" ? "No pause, put on watch" : "No pause"}
        </span>
        <span className="text-muted">{a.guard_name}</span>
        <span className="ml-auto font-mono text-[11.5px] whitespace-nowrap text-muted tabular-nums">{ago(a.t)}</span>
      </div>
      {a.trigger && <div className="mt-0.5 truncate text-[11.5px] text-ink-2" title={a.trigger.title}>Alert: {a.trigger.title}</div>}
      {a.reasons[0] && <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted" title={a.reasons.map((r) => r.detail).join("\n")}>{a.reasons[0].detail}</div>}
    </li>
  );
}

function Feed({ title, aside, empty, children }: { title: string; aside?: ReactNode; empty: string | null; children: ReactNode }) {
  return (
    <section className={cx(TILE, "px-6 py-5")}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[14px] font-semibold">{title}</h3>
        {aside && <span className="text-[11.5px] text-muted">{aside}</span>}
      </div>
      {empty ? <p className="mt-2 text-[12.5px] leading-snug text-muted">{empty}</p> : <ul className="mt-1.5">{children}</ul>}
    </section>
  );
}

/* ------------------------------------------------------------------ panel */
/** The chain stopped answering. Checking again re-reads the manifest; if the chain is gone the page falls back to "not attached". */
function Unreachable({ error, onRecheck, stale }: { error: string; onRecheck: () => Promise<void>; stale: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-bad-line bg-bad-soft px-4 py-3 text-[13px] text-bad">
      <span className="min-w-0 flex-1 basis-[320px] wrap-anywhere">
        <span className="font-semibold">The deployment's chain is not answering.</span> {stale ? "What is shown below is the last state that was read. " : ""}
        <span className="opacity-80">The server said: {error}</span>
      </span>
      <Button size="sm" disabled={busy} onClick={async () => { setBusy(true); await onRecheck().finally(() => setBusy(false)); }}>{busy ? "Checking" : "Check again"}</Button>
    </div>
  );
}

export function LivePanel({ onStatusChanged }: { onStatusChanged: () => void }) {
  const live = useApi<LiveState>("/api/firewall/live", 3000);
  const holds = useApi<HoldsState>("/api/firewall/holds?limit=8", 4000);
  const decisions = useApi<DecisionsState>("/api/firewall/decisions?limit=6", 4000);
  const pauses = useApi<PausesState>("/api/firewall/pauses?limit=6", 4000);
  const d = live.data;
  const recheck = async () => {
    await api.post("/api/firewall/live/attach").catch(() => {});
    onStatusChanged();
    live.reload();
  };

  if (!d) return live.error ? <Unreachable error={live.error} onRecheck={recheck} stale={false} /> : <Skeleton className="h-64 rounded-(--radius-card)" />;

  const names: Record<string, string> = {};
  for (const [name, a] of Object.entries(d.deployment.roles)) names[a.toLowerCase()] = name;
  for (const [name, a] of Object.entries(d.deployment.contracts)) names[a.toLowerCase()] = name;
  const nameOf = (a: string) => names[a.toLowerCase()] ?? null;
  const refresh = () => { live.reload(); holds.reload(); decisions.reload(); pauses.reload(); };
  const pendingOf = (g: GuardState) => (holds.data?.pending ?? g.holds.items.filter((h) => h.status === "pending")).filter((h) => h.guard.toLowerCase() === g.address.toLowerCase());
  const recentVerdicts = holds.data?.verdicts ?? [];

  return (
    <div className="space-y-3">
      {live.error && <Unreachable error={live.error} onRecheck={recheck} stale />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
        {d.deployment.sandbox ? <Pill>Local sandbox</Pill> : <Pill tone="warn">Not a sandbox: services propose only</Pill>}
        <span>chain {d.deployment.chain_id}</span>
        <span className="font-mono text-[12px]">{d.deployment.rpc}</span>
        <span className="font-mono text-[12px] tabular-nums">block {d.block}</span>
        <span>chain time {new Date(d.now * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
        <span className="text-faint">Times left count from the latest block, so they stand still until the next one is mined.</span>
      </div>

      <ServiceSwitches live={d} onChanged={refresh} />

      <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
        {d.guards.map((g) => <GuardCard key={g.address} g={g} now={d.now} block={d.block} pending={pendingOf(g)} nameOf={nameOf} />)}
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Feed
          title="Screener decisions" aside={decisions.data ? `${decisions.data.counts.approve} approved, ${decisions.data.counts.decline} declined` : undefined}
          empty={!decisions.data ? "Loading." : !decisions.data.available ? "The screener is not available on this deployment." : decisions.data.decisions.length === 0 ? "No request yet. A caller asks the screener before a large or administrative call." : null}
        >
          {decisions.data?.decisions.map((x) => <DecisionRow key={x.id} d={x} nameOf={nameOf} />)}
        </Feed>
        <Feed
          title="Verdicts on holds" aside={holds.data?.mode === "propose" ? "proposes only" : undefined}
          empty={!holds.data ? "Loading." : !holds.data.available ? "The verdict service is not available on this deployment." : recentVerdicts.length === 0 ? "No verdict yet. One is given when an exit goes into a hold." : null}
        >
          {recentVerdicts.map((v) => (
            <li key={v.id} className="border-t border-line py-2 first:border-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px]">
                <span className="font-semibold">{titleCase(VERDICT_WORD[v.verdict] ?? v.verdict)}</span>
                <span className="font-mono text-[11.5px] text-muted">hold {v.hold_id}</span>
                <span className="tabular-nums" title={ethExact(v.amount_wei)}>{eth(v.amount_wei)}</span>
                <span className="text-muted">for <Who name={nameOf(v.account)} address={v.account} className="text-ink-2" /></span>
                <span className="ml-auto font-mono text-[11.5px] whitespace-nowrap text-muted">{ago(v.t)}</span>
              </div>
              {v.reasons[0] && <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted" title={v.reasons.map((r) => r.detail).join("\n")}>{v.reasons[0].detail}</div>}
            </li>
          ))}
        </Feed>
        <Feed
          title="Guardian actions" aside={pauses.data?.watched.length ? `${pauses.data.watched.length} on watch` : undefined}
          empty={!pauses.data ? "Loading." : !pauses.data.available ? "The guardian is not available on this deployment." : pauses.data.actions.length === 0 ? "Nothing yet. The guardian acts when the monitor raises an alert on a guarded contract." : null}
        >
          {pauses.data?.actions.map((a) => <ActionRow key={a.id} a={a} />)}
        </Feed>
      </div>
    </div>
  );
}
