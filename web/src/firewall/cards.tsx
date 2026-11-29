/**
 * What happens inside a step, one card each. A transaction is a white card: it is what the chain
 * did. Anything a BreachZero service did (a screener decision, a verdict, a pause) is a grey card
 * with a round mark, so the two never read as the same kind of thing.
 */
import { ArrowRight, Check, ChevronDown, Clock, Eye, Gavel, Hourglass, Pause, Power, Radar, ScanSearch, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SeverityTag, cx } from "../components/ui";
import { detectorLabel } from "../monitor/model";
import { argText, errorTitle, eth, ethDelta, ethExact, gas, span, wei } from "./format";
import type { Item, TxItem } from "./model";
import { ErrorChip, Facts, Hex, Micro, Reasons, TwinTag, Who } from "./parts";
import type { DrillTx } from "./types";

export type NameOf = (address: string | null | undefined) => string | null;

/* ------------------------------------------------------------------ transactions */
function TxStatus({ tx, align = "right" }: { tx: DrillTx; align?: "left" | "right" }) {
  if (tx.status === "mined")
    return (
      <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold whitespace-nowrap text-ink">
        <Check size={13} strokeWidth={3} />
        Mined
      </span>
    );
  return (
    <span className={cx("flex min-w-0 flex-col gap-0.5", align === "right" ? "items-end text-right" : "items-start")}>
      <span className="text-[11.5px] font-medium whitespace-nowrap text-muted">Reverted{tx.error || tx.error_text ? " with" : ""}</span>
      {tx.error ? <ErrorChip name={errorTitle(tx.error)} title={tx.error_text ?? undefined} /> : tx.error_text ? <code className="max-w-full truncate font-mono text-[12px] text-ink" title={tx.error_text}>{tx.error_text}</code> : null}
    </span>
  );
}

function TxDetails({ tx, nameOf }: { tx: DrillTx; nameOf: NameOf }) {
  const args = Object.entries(tx.error?.args ?? {});
  const moved = tx.balances.filter((b) => wei(b.delta_wei) !== 0n);
  return (
    <div className="space-y-3 border-t border-line px-3.5 py-3">
      {tx.error && (
        <div>
          <Micro className="mb-1.5">Error and its arguments</Micro>
          <Facts rows={[["error", tx.error.signature], ...args.map(([k, v]): [string, ReactNode] => [k, argText(v)])]} />
        </div>
      )}
      <div>
        <Micro className="mb-1.5">Transaction</Micro>
        <Facts
          rows={[
            ["hash", tx.tx_hash],
            ["block", String(tx.block)],
            ["from", `${tx.from}${nameOf(tx.from) ? ` (${nameOf(tx.from)})` : ""}`],
            ["to", tx.to ? `${tx.to} (${tx.target})` : "contract creation"],
            ...(tx.created ? [["created", tx.created] as [string, ReactNode]] : []),
            ["call", tx.call],
            ["value", <span title={ethExact(tx.value_wei)}>{eth(tx.value_wei, 6)}</span>],
            ["gas used", gas(tx.gas_used)],
            ["fee", <span title={ethExact(tx.fee_wei)}>{eth(tx.fee_wei, 6)}</span>],
          ]}
        />
      </div>
      <div>
        <Micro className="mb-1.5">Balances{moved.length ? "" : ": nothing moved"}</Micro>
        <div className="overflow-x-auto rounded-[10px] border border-line bg-sunken">
          <table className="w-full min-w-[340px] text-[11.5px]">
            <tbody>
              {tx.balances.map((b) => {
                const d = wei(b.delta_wei);
                return (
                  <tr key={b.address} className="border-b border-line last:border-0">
                    <td className="max-w-[150px] truncate px-3 py-1.5 text-ink-2" title={`${b.name} ${b.address}`}>{b.name}</td>
                    <td className="px-2 py-1.5 text-right font-mono whitespace-nowrap text-muted tabular-nums" title={ethExact(b.before_wei)}>{eth(b.before_wei)}</td>
                    <td className="px-1 py-1.5 text-faint">to</td>
                    <td className="px-2 py-1.5 text-right font-mono whitespace-nowrap text-muted tabular-nums" title={ethExact(b.after_wei)}>{eth(b.after_wei)}</td>
                    <td className={cx("px-3 py-1.5 text-right font-mono font-semibold whitespace-nowrap tabular-nums", d > 0n ? "text-ink" : d < 0n ? "text-bad" : "text-faint")} title={ethExact(b.delta_wei)}>{ethDelta(b.delta_wei)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1.5 text-[11px] text-faint">The sender's change leaves out the gas fee, so it is what the call itself moved.</p>
      </div>
    </div>
  );
}

/**
 * One transaction: who sent what to whom, and what the chain did with it. The decoded error,
 * the balances and the full hash open on demand.
 */
export function TxCard({ tx, nameOf, showTwin = true, compact }: { tx: DrillTx; nameOf: NameOf; showTwin?: boolean; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={cx("group flex w-full items-start gap-3 text-left", compact ? "px-3 py-2" : "px-3.5 py-2.5")}>
        <span className="min-w-0 flex-1">
          {!compact && (
            <span className="mb-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-muted">
              <span className="font-medium text-ink-2">{tx.actor}</span>
              <ArrowRight size={11} className="shrink-0 text-faint" />
              <span className="max-w-[220px] truncate" title={tx.to ? `${tx.target} ${tx.to}` : tx.target}>{tx.target}</span>
              {showTwin && tx.twin && <TwinTag twin={tx.twin} className="ml-1" />}
            </span>
          )}
          <span className={cx("block leading-snug font-semibold", compact ? "text-[13px]" : "text-[13.5px]")}>{tx.label}</span>
          <span className="mt-0.5 flex min-w-0 items-center gap-x-2 font-mono text-[11px] text-muted">
            <span className="min-w-0 truncate" title={tx.call}>{tx.call}</span>
            <span className="shrink-0 tabular-nums" title="Gas used">{gas(tx.gas_used)} gas</span>
            {!compact && <Hex value={tx.tx_hash} className="hidden shrink-0 text-faint sm:inline" />}
          </span>
        </span>
        <span className="flex max-w-[56%] shrink-0 items-start gap-1.5">
          <TxStatus tx={tx} />
          <ChevronDown size={14} className={cx("mt-0.5 shrink-0 text-faint transition-transform group-hover:text-ink", open && "rotate-180")} aria-label={open ? "Hide the details" : "Show the details"} />
        </span>
      </button>
      {open && <TxDetails tx={tx} nameOf={nameOf} />}
    </div>
  );
}

/* ------------------------------------------------------------------ services */
function ServiceCard({ icon, who, aside, title, children, tone }: { icon: ReactNode; who: string; aside?: ReactNode; title: ReactNode; children?: ReactNode; tone?: "plain" | "act" }) {
  return (
    <div className="flex gap-3 rounded-[14px] bg-sunken px-3.5 py-3">
      <span className={cx("flex size-7 shrink-0 items-center justify-center rounded-full border", tone === "act" ? "border-ink bg-ink text-on-ink" : "border-line-strong bg-surface text-ink")}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <Micro>{who}</Micro>
          {aside && <span className="shrink-0 font-mono text-[11.5px] text-muted tabular-nums">{aside}</span>}
        </div>
        <div className="mt-0.5 text-[14px] leading-snug font-semibold wrap-break-word">{title}</div>
        {children}
      </div>
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="mt-1 text-[12.5px] leading-snug text-ink-2">{children}</p>;

function DecisionCard({ item, nameOf }: { item: Extract<Item, { kind: "decision" }>; nameOf: NameOf }) {
  const d = item.decision;
  const sim = d.simulation;
  const approved = d.decision === "approve";
  return (
    <ServiceCard
      icon={<ScanSearch size={14} />} who="Screener · layer 3" aside={`${d.latency_ms} ms`} tone={approved ? "act" : "plain"}
      title={
        <>
          {approved ? "Approved and signed" : d.route === "hold" ? "Declined: use the hold path" : "Declined, nothing signed"}
          <span className="font-normal text-muted"> · </span>
          <code className="font-mono text-[12.5px] font-medium">{d.function ?? d.selector}</code>
          <span className="font-normal text-muted"> for </span>
          <Who name={nameOf(d.account)} address={d.account} />
        </>
      }
    >
      {sim && (
        <Note>
          Simulated on a private copy of the chain{sim.block != null ? ` at block ${sim.block}` : ""}:{" "}
          {sim.ok ? <>the call goes through{sim.outflow_wei && wei(sim.outflow_wei) > 0n ? <> and <span title={ethExact(sim.outflow_wei)}>{eth(sim.outflow_wei)}</span> leaves the contract</> : null}.</> : <>the call reverts{sim.revert ? <> with <code className="font-mono text-[12px] font-semibold text-ink">{errorTitle(sim.revert)}</code></> : null}.</>}
          {approved && " The attestation covers this one call and expires after a few blocks."}
        </Note>
      )}
      <Reasons reasons={d.reasons} className="mt-2" />
    </ServiceCard>
  );
}

function HoldCard({ item, nameOf }: { item: Extract<Item, { kind: "hold" }>; nameOf: NameOf }) {
  const h = item.hold;
  return (
    <ServiceCard
      icon={<Hourglass size={14} />} who="Hold seen · layer 4" aside={`hold ${h.hold_id}`}
      title={<><span title={ethExact(h.amount_wei)}>{eth(h.amount_wei)}</span> held for <Who name={nameOf(h.account)} address={h.account} /></>}
    >
      <Note>
        {h.forced ? "A forced hold: a verdict cancelled an earlier hold of this account, so this one waits longer and only the account itself can cancel it." : "The amount stays in the contract."}{" "}
        {h.seconds_left > 0 ? `Anyone can pay it out in ${span(h.seconds_left)}, or sooner if the verdict service approves it.` : "Its delay has passed: anyone can pay it out."}
      </Note>
    </ServiceCard>
  );
}

const VERDICT: Record<string, { title: string; note: string }> = {
  approve: { title: "Approved: released early", note: "The hold is paid out now instead of after its delay." },
  cancel: { title: "Cancelled: credited back", note: "The amount goes back to the account's balance inside the contract. Nothing is paid out and nothing is taken." },
  leave: { title: "Left alone: stays pending", note: "The service sends nothing. The hold pays out after its delay." },
};

function VerdictCard({ item }: { item: Extract<Item, { kind: "verdict" }> }) {
  const v = item.verdict;
  const text = VERDICT[v.verdict] ?? { title: v.verdict, note: "" };
  return (
    <ServiceCard icon={<Gavel size={14} />} who="Verdict service · layer 4" aside={`hold ${v.hold_id}`} title={text.title} tone={v.verdict === "leave" ? "plain" : "act"}>
      <Note>{text.note}{v.verdict !== "leave" && !v.executed ? " Proposed only: the service did not send the transaction." : ""}</Note>
      <Reasons reasons={v.reasons} className="mt-2" />
    </ServiceCard>
  );
}

function ReleaseCard({ item }: { item: Extract<Item, { kind: "release" }> }) {
  const r = item.release;
  return (
    <ServiceCard icon={<Undo2 size={14} />} who="Hold finalized · layer 4" aside={`hold ${r.hold_id}`} title={<><span title={ethExact(r.amount_wei)}>{eth(r.amount_wei)}</span> paid to the hold's own account</>}>
      <Note>The delay has passed. finalizeHold can be sent by anyone; here the verdict service sent it.</Note>
    </ServiceCard>
  );
}

function GuardianCard({ item, nameOf }: { item: Extract<Item, { kind: "guardian" }>; nameOf: NameOf }) {
  const a = item.action;
  const paused = a.action === "pause";
  const title = paused
    ? <>Paused <code className="font-mono text-[13px]">{a.scope}</code> on {a.guard_name} for {span(a.duration)}</>
    : a.action === "watch" ? "No pause: the parties are put on watch" : "No pause";
  return (
    <ServiceCard icon={paused ? <Pause size={14} /> : <Eye size={14} />} who="Guardian · layer 5" title={title} tone={paused ? "act" : "plain"}>
      {paused && <Note>Only this scope stops. The pause ends by itself and the contract refuses a second one until a cooldown has passed.{!a.executed ? " Proposed only: the guardian did not send the transaction." : ""}</Note>}
      {a.watched.length > 0 && (
        <Note>
          Watching{" "}
          {a.watched.map((w, i) => (
            <span key={w}>{i > 0 && ", "}<Who name={nameOf(w)} address={w} className="font-medium" /></span>
          ))}
          . A later alert at high or above that involves one of them pauses.
        </Note>
      )}
      <Reasons reasons={a.reasons} className="mt-2" />
    </ServiceCard>
  );
}

function AlertCard({ item }: { item: Extract<Item, { kind: "alert" }> }) {
  const a = item.alert;
  return (
    <ServiceCard icon={<Radar size={14} />} who="Monitor alert · layer 5" aside={a.block_number != null ? `block ${a.block_number}` : undefined} title={a.title}>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted">
        <SeverityTag severity={a.severity} />
        <span>{detectorLabel(a.detector)}</span>
        <span>risk {a.risk_score} of 100</span>
      </div>
      <p className="mt-1.5 line-clamp-3 text-[12.5px] leading-snug text-ink-2" title={a.suspected_behavior}>{a.suspected_behavior}</p>
    </ServiceCard>
  );
}

function ClockCard({ item }: { item: Extract<Item, { kind: "clock" }> }) {
  return (
    <ServiceCard icon={<Clock size={14} />} who="Sandbox clock" aside={`chain time ${item.chainTime}`} title={`Moved forward ${span(item.advanced)}${item.reason ? `, ${item.reason}` : ""}`}>
      <Note>Only a test chain can do this. Delays and pauses are measured in chain time, so this is how the drill waits them out.</Note>
    </ServiceCard>
  );
}

const SERVICE_LABEL = { screener: "Screener", verdicts: "Verdict service", guardian: "Guardian" } as const;

function ServicesCard({ item }: { item: Extract<Item, { kind: "services" }> }) {
  return (
    <ServiceCard icon={<Power size={14} />} who="BreachZero services" title={item.note || "Services switched"}>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {(Object.keys(SERVICE_LABEL) as (keyof typeof SERVICE_LABEL)[]).map((k) => (
          <span key={k} className={cx("inline-flex h-[22px] items-center gap-1.5 rounded-[6px] border px-2 text-[11.5px] font-medium whitespace-nowrap", item.switches[k] ? "border-line-strong bg-surface text-ink" : "border-dashed border-line-strong text-muted")}>
            <span className={cx("size-1.5 rounded-full", item.switches[k] ? "bg-ok" : "bg-faint")} />
            {SERVICE_LABEL[k]} {item.switches[k] ? "on" : "off"}
          </span>
        ))}
      </div>
    </ServiceCard>
  );
}

/** Anything in a step that is not a transaction. */
export function ItemCard({ item, nameOf }: { item: Exclude<Item, TxItem>; nameOf: NameOf }) {
  switch (item.kind) {
    case "decision": return <DecisionCard item={item} nameOf={nameOf} />;
    case "hold": return <HoldCard item={item} nameOf={nameOf} />;
    case "verdict": return <VerdictCard item={item} />;
    case "release": return <ReleaseCard item={item} />;
    case "guardian": return <GuardianCard item={item} nameOf={nameOf} />;
    case "alert": return <AlertCard item={item} />;
    case "clock": return <ClockCard item={item} />;
    case "services": return <ServicesCard item={item} />;
  }
}
