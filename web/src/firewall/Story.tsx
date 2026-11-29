/**
 * A drill told step by step. On the left the acts are the spine, each with its layer, its
 * point and its steps. On the right the selected step: who does what, what is expected, what the
 * chain did. When the same thing was tried on the unprotected twin and on the guarded twin, the
 * two outcomes stand side by side, because that contrast is what the drill is for.
 */
import { Check, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { motion } from "motion/react";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { cx } from "../components/ui";
import { plural } from "../lib/format";
import { ItemCard, TxCard, type NameOf } from "./cards";
import { errorTitle, errorTitleFromText, eth, ethExact, wei } from "./format";
import { blocksOf, guardRevert, headTx, isAttack, nameOf, outcomeOf, pairOf, stepsOfAct, txsOf, twinOf, type ActView, type DrillState, type StepView } from "./model";
import { DISPLAY, ErrorChip, Expectation, Micro, TILE, TwinTag } from "./parts";
import type { DrillTx, Layer, Twin } from "./types";

const layerOf = (s: DrillState, n: number): Layer | undefined => s.info?.layers.find((l) => l.layer === n);

/* ------------------------------------------------------------------ progress */
/** The acts in a row: done, running, still to come. Each one jumps to its first step. */
export function ActTrack({ s, selectedAct, onJump, moving }: { s: DrillState; selectedAct: number | null; onJump: (act: number) => void; moving: boolean }) {
  if (!s.acts.length) return null;
  return (
    <div className="scroll-thin flex items-center overflow-x-auto pb-0.5">
      {s.acts.map((a, i) => {
        const steps = stepsOfAct(s, a.act);
        const done = steps.filter((st) => st.ok !== null).length;
        const failed = steps.filter((st) => st.ok === false).length;
        const now = moving && s.act === a.act && s.status === "running";
        // Over when the drill went on to a later act or ran to its end; a stopped or cut-off drill leaves its last act open.
        const over = a.started && !now && (s.acts.some((b) => b.act > a.act && b.started) || (s.status === "finished" && !s.result?.stopped));
        const layer = layerOf(s, a.layer);
        return (
          <Fragment key={a.act}>
            {i > 0 && (
              <span className="relative mx-1.5 h-px min-w-3 flex-1 bg-line">
                <motion.span className="absolute inset-y-0 left-0 bg-ink" initial={false} animate={{ width: a.started ? "100%" : "0%" }} transition={{ duration: 0.4 }} />
              </span>
            )}
            <button
              type="button" disabled={!steps.length} onClick={() => onJump(a.act)} title={`Act ${a.act}: ${a.title}`} aria-current={selectedAct === a.act ? "step" : undefined}
              className={cx(
                "flex shrink-0 items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1.5 text-[12.5px] font-medium whitespace-nowrap transition-colors",
                now ? "bg-ink text-on-ink" : failed ? "bg-bad text-on-status" : a.started ? "text-ink hover:bg-ink/5" : "text-faint",
                selectedAct === a.act && !now && !failed && "bg-ink/[0.07]",
              )}
            >
              <span className={cx("flex size-[15px] items-center justify-center rounded-full border", now ? "border-on-ink/60" : failed ? "border-on-status/70" : over ? "border-ink bg-ink text-on-ink" : "border-line-strong")}>
                {now ? <span className="size-[7px] animate-breathe rounded-full bg-on-ink" /> : failed ? <X size={9} strokeWidth={3.5} /> : over ? <Check size={9} strokeWidth={3.5} /> : null}
              </span>
              Act {a.act}
              {layer && <span className={cx("hidden 2xl:inline", now ? "text-on-ink/60" : failed ? "text-on-status/80" : "text-muted")}>{layer.name}</span>}
              {a.started && <span className={cx("font-mono text-[11px] tabular-nums", now ? "text-on-ink/60" : failed ? "text-on-status/80" : "text-muted")}>{failed ? `${failed} failed` : done}</span>}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ spine */
function OutcomeTag({ step, on }: { step: StepView; on: boolean }) {
  const o = outcomeOf(step);
  if (!o) return null;
  if (o.tone === "loss" || o.tone === "leak")
    return (
      <span className={cx("inline-flex min-w-0 items-center gap-1 font-semibold", on ? "text-on-ink" : o.tone === "loss" ? "text-bad" : "text-warn")}>
        <TriangleAlert size={11} strokeWidth={2.5} className="shrink-0" />
        <span className="truncate">{o.text}</span>
      </span>
    );
  if (o.tone === "guard")
    return (
      <span className={cx("inline-flex min-w-0 items-center gap-1 font-mono font-medium", on ? "text-on-ink" : "text-ink")} title={`Reverted with ${o.text}`}>
        <ShieldCheck size={11} strokeWidth={2.5} className="shrink-0" />
        <span className="truncate">{o.text}</span>
      </span>
    );
  return <span className="truncate">{o.text}</span>;
}

function StepRow({ step, on, onPick, moving }: { step: StepView; on: boolean; onPick: () => void; moving: boolean }) {
  const failed = step.ok === false;
  return (
    <li>
      <button
        type="button" data-step={step.id} onClick={onPick} aria-pressed={on}
        className={cx(
          "grid w-full grid-cols-[30px_minmax(0,1fr)_auto] items-start gap-x-2 rounded-[12px] px-2.5 py-2 text-left transition-colors",
          on ? "bg-ink text-on-ink" : failed ? "bg-bad-soft hover:bg-bad-soft" : "hover:bg-sunken",
        )}
      >
        <span className={cx("pt-px font-mono text-[11.5px] tabular-nums", on ? "text-on-ink/60" : "text-muted")}>{step.id}</span>
        <span className="min-w-0">
          <span className="line-clamp-2 text-[13px] leading-snug font-semibold" title={step.title}>{step.title}</span>
          <span className={cx("mt-0.5 flex min-w-0 items-center gap-x-1.5 text-[11.5px]", on ? "text-on-ink/60" : "text-muted")}>
            <span className="shrink-0">{step.actor}</span>
            {step.ok !== null && outcomeOf(step) && <span className="shrink-0 opacity-60">·</span>}
            <OutcomeTag step={step} on={on} />
          </span>
        </span>
        <span className="pt-0.5">
          {step.ok === null && !moving ? (
            <span className={cx("text-[11px] font-semibold whitespace-nowrap", on ? "text-on-ink/70" : "text-warn")}>No result</span>
          ) : step.ok === null ? (
            <span className={cx("block size-2 animate-breathe rounded-full", on ? "bg-on-ink" : "bg-ink")} aria-label="Running" />
          ) : failed ? (
            <span className="inline-flex h-[20px] items-center gap-1 rounded-[6px] bg-bad px-1.5 text-[11px] font-semibold whitespace-nowrap text-on-status">
              <X size={11} strokeWidth={3} />
              Not as expected
            </span>
          ) : (
            <Check size={14} strokeWidth={2.5} className={on ? "text-on-ink/70" : "text-faint"} aria-label="As expected" />
          )}
        </span>
      </button>
    </li>
  );
}

function ActBlock({ s, act, selected, onPick, moving }: { s: DrillState; act: ActView; selected: string | null; onPick: (id: string) => void; moving: boolean }) {
  const steps = stepsOfAct(s, act.act);
  const layer = layerOf(s, act.layer);
  const failed = steps.filter((st) => st.ok === false).length;
  return (
    <section className={cx("px-3 pt-4 first:pt-3", !act.started && "opacity-50")}>
      <div className="px-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <Micro>Act {act.act} · layer {act.layer}{layer ? `: ${layer.name}` : ""}</Micro>
          {act.started && <span className={cx("shrink-0 font-mono text-[11px] tabular-nums", failed ? "font-semibold text-bad" : "text-muted")}>{failed ? `${failed} failed` : plural(steps.length, "step")}</span>}
        </div>
        <h3 className={cx(DISPLAY, "mt-1 text-[16px] leading-snug tracking-[-0.02em]")}>{act.title}</h3>
        {act.summary && <p className="mt-1 text-[12.5px] leading-snug text-muted">{act.summary}</p>}
      </div>
      {steps.length > 0 && (
        <ol className="mt-2 space-y-px">
          {steps.map((st) => <StepRow key={st.id} step={st} on={selected === st.id} onPick={() => onPick(st.id)} moving={moving} />)}
        </ol>
      )}
    </section>
  );
}

/** The acts and their steps. While the drill moves, the list keeps the selected step in view. */
export function Spine({ s, selected, onPick, follow, moving, className }: { s: DrillState; selected: string | null; onPick: (id: string) => void; follow: boolean; moving: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scroll the list itself, never the page: on a small window the list is not a scrolling pane.
    const el = box.current, row = selected ? el?.querySelector<HTMLElement>(`[data-step="${selected}"]`) : null;
    if (!el || !row || el.scrollHeight <= el.clientHeight) return;
    const top = row.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    const margin = 96;
    if (top < el.scrollTop + margin || top + row.offsetHeight > el.scrollTop + el.clientHeight - margin) el.scrollTo({ top: Math.max(0, top - el.clientHeight / 3), behavior: follow ? "smooth" : "auto" });
  }, [selected, follow]);

  return (
    <section className={cx(TILE, "flex min-h-0 flex-col", className)}>
      <div ref={box} className="scroll-thin min-h-0 flex-1 overflow-y-auto pb-3">
        {s.acts.map((a) => <ActBlock key={a.act} s={s} act={a} selected={selected} onPick={onPick} moving={moving} />)}
      </div>
      <div className="hidden shrink-0 border-t border-line px-5 py-2.5 text-[11.5px] text-faint fit:block">
        <kbd className="font-mono">↑</kbd> <kbd className="font-mono">↓</kbd> to move through the steps.
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ twin contrast */
interface Side {
  twin: Twin;
  step: StepView | null;
  txs: DrillTx[];
}

/** The line a side leads with: what was lost, what stopped it, or simply what the chain did. */
function Headline({ side, moving }: { side: Side; moving: boolean }) {
  const step = side.step;
  if (!step) return null;
  const head = headTx(step);
  // Until the step reports, its transactions are still arriving: say so and judge nothing.
  if (step.ok === null)
    return moving ? (
      <div className="flex items-center gap-2 text-[13px] font-medium text-muted">
        <span className="size-2 animate-breathe rounded-full bg-ink" />
        Running
      </div>
    ) : <div className="text-[13px] font-medium text-warn">No result: the recording ends inside this step.</div>;
  const f = step.facts;
  const attack = isAttack(step);
  const revert = guardRevert(step) ?? (head?.status === "reverted" ? head : null);
  const balance = attack && f.target_before_wei !== undefined && f.target_after_wei !== undefined
    ? { before: String(f.target_before_wei), after: String(f.target_after_wei) } : null;

  if (revert) {
    const name = revert.error ? errorTitle(revert.error) : errorTitleFromText(revert.error_text, attack ? f.error : null);
    return (
      <div>
        <Micro>{name ? "Reverted with" : "Outcome"}</Micro>
        <div className="mt-1.5">
          {name ? <ErrorChip name={name} size="lg" title={revert.error_text ?? undefined} /> : <span className={cx(DISPLAY, "text-[24px] leading-7")}>Reverted, no reason given</span>}
        </div>
        {attack && wei(f.lost_wei) === 0n && wei(f.taken_wei) === 0n && (
          <p className="mt-2 text-[13px] leading-snug text-ink-2">
            <span className="font-semibold text-ink">Lost nothing.</span>{" "}
            {balance && <>The contract still holds <span title={ethExact(balance.after)}>{eth(balance.after)}</span>.</>}
          </p>
        )}
      </div>
    );
  }
  if (attack && f.status === "mined") {
    const lost = wei(f.lost_wei), taken = wei(f.taken_wei);
    const tone = lost > 0n || side.twin === "guarded" ? "text-bad" : "text-warn";
    return (
      <div>
        <Micro className={tone}>{lost > 0n ? "Lost" : "Left with no check"}</Micro>
        <div className={cx("figure mt-1.5 text-[38px] 2xl:text-[44px]", tone)} title={ethExact(lost > 0n ? lost : taken)}>
          {eth(lost > 0n ? lost : taken).replace(" ETH", "")}<span className="ml-1.5 text-[0.5em] tracking-[-0.02em]">ETH</span>
        </div>
        <p className="mt-2 text-[13px] leading-snug text-ink-2">
          {lost > 0n ? "Other members' money is gone." : "Nobody else's money: the sender's own deposit."}{" "}
          {balance && <>The contract went from <span title={ethExact(balance.before)}>{eth(balance.before)}</span> to <span title={ethExact(balance.after)}>{eth(balance.after)}</span>.</>}
        </p>
      </div>
    );
  }
  if (!head) return null;
  return (
    <div>
      <Micro>Outcome</Micro>
      <div className={cx(DISPLAY, "mt-1 text-[24px] leading-7")}>{head.status === "mined" ? "Call mined" : "Call reverted"}</div>
    </div>
  );
}

function SideCard({ side, selected, nameOf: names, onPick, pending, moving }: { side: Side; selected: boolean; nameOf: NameOf; onPick?: () => void; pending?: ReactNode; moving: boolean }) {
  const open = side.twin === "open";
  const lostSomething = !!side.step && isAttack(side.step) && side.step.facts.status === "mined";
  return (
    <div className={cx("flex min-w-0 flex-col rounded-[18px] border p-4", lostSomething ? "border-bad-line bg-bad-soft" : "border-line bg-surface")}>
      <div className="flex items-center justify-between gap-2">
        <TwinTag twin={side.twin} className="text-[12.5px]" />
        {side.step && onPick && !selected ? (
          <button type="button" onClick={onPick} className="font-mono text-[11.5px] font-medium text-muted underline decoration-line-strong underline-offset-2 hover:text-ink">step {side.step.id}</button>
        ) : side.step ? <span className="font-mono text-[11.5px] text-muted">step {side.step.id}</span> : null}
      </div>
      <p className="mt-0.5 text-[11.5px] text-muted">{open ? "The contract as written, with no guard." : "The same vulnerable code, with the guard added."}</p>
      {side.step ? (
        <>
          <div className="mt-4 mb-4 min-h-[92px]"><Headline side={side} moving={moving} /></div>
          <div className="mt-auto space-y-1.5">
            {side.txs.map((tx) => <TxCard key={tx.tx_hash} tx={tx} nameOf={names} showTwin={false} compact />)}
          </div>
        </>
      ) : (
        <div className="mt-4 flex min-h-[92px] flex-1 items-center rounded-[12px] border border-dashed border-line-strong px-3 text-[12.5px] text-muted">{pending}</div>
      )}
    </div>
  );
}

/** The same thing tried on both twins. `mine` is the step on screen; its counterpart comes from the paired step. */
function TwinBoard({ s, step, onPick, moving }: { s: DrillState; step: StepView; onPick: (id: string) => void; moving: boolean }) {
  const other = pairOf(s, step);
  const mine = twinOf(step);
  const names: NameOf = (a) => nameOf(s, a);
  const side = (twin: Twin): Side => {
    const from = mine === twin ? step : other;
    return { twin, step: from, txs: from ? txsOf(from) : [] };
  };
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {(["open", "guarded"] as Twin[]).map((twin) => {
        const sd = side(twin);
        return (
          <SideCard
            key={twin} side={sd} selected={sd.step?.id === step.id} nameOf={names} onPick={sd.step ? () => onPick(sd.step!.id) : undefined} moving={moving}
            pending={twin === "guarded" ? (moving ? "The same thing is tried against the guarded twin in the next step." : "This drill did not get to the guarded twin.") : "No run against the unprotected twin."}
          />
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ the step */
export function StepDetail({ s, step, onPick, moving, className }: { s: DrillState; step: StepView | null; onPick: (id: string) => void; moving: boolean; className?: string }) {
  const names: NameOf = (a) => nameOf(s, a);
  if (!step)
    return (
      <section className={cx(TILE, "flex flex-col items-center justify-center px-6 py-16 text-center", className)}>
        <div className="text-[14px] font-medium">{moving ? (s.setup ?? "Waiting for the first step") : "The recording ends before the first step"}</div>
        <p className="mt-1 max-w-sm text-[13px] text-muted">{moving ? "The drill starts its own private chain, deploys the demo contracts and then plays its steps here." : "Nothing was sent to a chain."}</p>
      </section>
    );
  const act = s.acts.find((a) => a.act === step.act);
  const layer = act ? layerOf(s, act.layer) : undefined;
  // Side by side when this step has a counterpart on the other twin, or is an attack on the open twin whose counterpart is still to come.
  const paired = !!pairOf(s, step) || (isAttack(step) && twinOf(step) === "open");
  const blocks = blocksOf(step);
  const exploit = s.exploits[step.id];
  const failed = step.ok === false;

  return (
    <section className={cx(TILE, "scroll-thin min-h-0 overflow-y-auto", className)}>
      <motion.div key={step.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="mx-auto max-w-[980px] px-5 py-5 sm:px-7 sm:py-6">
        {failed && (
          <div className="mb-4 flex items-start gap-3 rounded-[14px] bg-bad px-4 py-3 text-on-status" role="alert">
            <TriangleAlert size={20} strokeWidth={2.25} className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className={cx(DISPLAY, "text-[17px] leading-6")}>This step did not go as expected</div>
              <p className="mt-0.5 text-[13px] leading-snug text-on-status/90">Read what the chain did against what was expected below. The drill reports it as failed.</p>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <Micro>Act {step.act}{layer ? ` · layer ${layer.layer}: ${layer.name}` : ""}</Micro>
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[11.5px] text-muted">step {step.id} · {step.actor}</span>
            <Expectation ok={step.ok} moving={moving} />
          </div>
        </div>
        <h2 className={cx(DISPLAY, "mt-2 text-[24px] leading-[1.15] wrap-break-word 2xl:text-[28px]")}>{step.title}</h2>

        <div className="mt-4">
          <Micro className="mb-1">Expected</Micro>
          <p className="max-w-[760px] text-[14px] leading-relaxed text-ink-2">{step.expected}</p>
        </div>

        <div className="mt-5 space-y-2.5">
          {paired && <TwinBoard s={s} step={step} onPick={onPick} moving={moving} />}
          {blocks.map((b) => {
            if (b.kind === "item") return <ItemCard key={b.key} item={b.item} nameOf={names} />;
            if (paired) return null; // the board above already holds this step's transactions
            if (b.kind === "twins")
              return (
                <div key={b.key} className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {(["open", "guarded"] as Twin[]).map((twin) => (
                    <div key={twin} className="min-w-0 space-y-1.5">
                      <TwinTag twin={twin} className="px-1" />
                      {b[twin].map((tx) => <TxCard key={tx.tx_hash} tx={tx} nameOf={names} showTwin={false} />)}
                    </div>
                  ))}
                </div>
              );
            return <div key={b.key} className="space-y-1.5">{b.txs.map((tx) => <TxCard key={tx.tx_hash} tx={tx} nameOf={names} />)}</div>;
          })}
          {step.ok === null && step.items.length === 0 && <p className="text-[13px] text-muted">{moving ? "Sending the transactions." : "Nothing was recorded for this step."}</p>}
        </div>

        {step.observed !== null && (
          <div className={cx("mt-5 rounded-[14px] border px-4 py-3", failed ? "border-bad bg-bad-soft" : "border-line bg-sunken")}>
            <Micro className={cx("mb-1", failed && "text-bad")}>What the chain did</Micro>
            <p className="max-w-[760px] text-[14px] leading-relaxed text-ink wrap-anywhere">{step.observed}</p>
          </div>
        )}
        {exploit?.note && <p className="mt-3 max-w-[760px] text-[12.5px] leading-snug text-muted">{exploit.note}</p>}
      </motion.div>
    </section>
  );
}

/* ------------------------------------------------------------------ layout */
/**
 * One fixed screen on a large window (the panes scroll, the page does not), an ordinary page on a
 * small one with the step on top, so the current step is always the first thing on screen.
 */
export function Story({ s, selected, onPick, follow, moving }: { s: DrillState; selected: StepView | null; onPick: (id: string) => void; follow: boolean; moving: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] fit:min-h-0 fit:flex-1 fit:grid-rows-[minmax(0,1fr)]">
      <StepDetail s={s} step={selected} onPick={onPick} moving={moving} className="xl:order-2" />
      <Spine s={s} selected={selected?.id ?? null} onPick={onPick} follow={follow} moving={moving} className="xl:order-1" />
    </div>
  );
}
