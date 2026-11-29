/**
 * The two hero screens of the request flow: the first screen and the funding step.
 *
 * Badge, a headline in the dashboard's voice, one line, then a single command bar (the repo and
 * who pays on the first screen; who pays, target and contact on the funding step). Under it, the
 * chain visual, sized to whatever height is left so the screen fits the window.
 */
import { motion } from "motion/react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, LoaderCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { cx } from "../components/ui";
import type { RepoCheck } from "../lib/github";
import { ChainStage, STAGE_VIEWBOX } from "./stage";
import { ChainVisual } from "./visuals";

type Funding = "self" | "community" | null;
export type HeroCtx = {
  repo: string; setRepo: (v: string) => void; check: RepoCheck;
  funding: Funding; setFunding: (f: "self" | "community") => void;
  goal: number; setGoal: (n: number) => void; contact: string; setContact: (s: string) => void;
  projectName: string; next: () => void; back: () => void; fundingOk: boolean;
  /** Opening the campaign on the escrow: the step it is on, and why it failed. */
  opening?: string | null; openError?: string | null;
};

const DISPLAY = "font-display font-bold tracking-[-0.04em]";
const cleanRepo = (v: string) => v.replace(/^(https?:\/\/)?(www\.)?github\.com\//, "");

export function HeroScreen({ screen, ctx }: { screen: "start" | "fund"; ctx: HeroCtx }) {
  const start = screen === "start";
  return (
    <section className="relative flex min-h-0 flex-1 flex-col">
      <div className="relative z-10 flex shrink-0 flex-col items-center text-center">
        <h1 className={cx(DISPLAY, "text-[36px] leading-[1] [view-transition-name:hero-title] sm:text-[52px] lg:text-[60px]")}>
          {start ? "Get your contract attacked" : "Fund the audit"}
          <span className="block text-faint">{start ? "before someone else does." : "yourself, or with your community."}</span>
        </h1>
        <p className="mt-4 max-w-[540px] text-[15px] leading-relaxed text-ink-2 [view-transition-name:hero-sub]">
          {start
            ? "AI agents attack it in an isolated sandbox. Every finding comes with a test that proves it. You pay, or your community does."
            : "Pay for it yourself, or open a public campaign where every donation is listed. Nothing is charged now."}
        </p>
        <div className="mt-5 flex w-full justify-center [view-transition-name:hero-bar]">{start ? <CommandBar ctx={ctx} /> : <FundBar ctx={ctx} />}</div>
      </div>

      {/* the stage: the same place and view as on the campaign page */}
      <ChainStage><ChainVisual mode={start ? "attack" : "fund"} viewBox={start ? STAGE_VIEWBOX : undefined} /></ChainStage>

      <div className={cx("absolute inset-x-0 bottom-0 hidden flex-wrap items-center justify-center gap-x-8 gap-y-1", start && "sm:flex")}>
        <span className="font-mono text-[10.5px] tracking-[0.16em] text-faint uppercase">What attacks your contract</span>
        {["Slither", "Mythril", "Echidna", "Medusa", "Foundry", "Claude"].map((t) => (
          <span key={t} className="font-display text-[16px] font-bold tracking-[-0.02em] text-ink/30">{t}</span>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ command bars */

const BAR = "flex w-full flex-col gap-2 rounded-[22px] border border-line bg-surface p-2 shadow-[0_20px_50px_-30px_rgba(11,11,12,0.45)] sm:h-16 sm:flex-row sm:items-center sm:rounded-full";
const GO = "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-semibold whitespace-nowrap text-on-brand transition-colors hover:bg-brand-strong disabled:opacity-40";

function CommandBar({ ctx }: { ctx: HeroCtx }) {
  return (
    <div className="flex w-full max-w-[600px] flex-col items-center gap-3">
      <div className={BAR}>
        <div className="flex h-12 min-w-0 flex-1 items-center">
          <span className="pl-4 font-mono text-[14px] text-faint">github.com/</span>
          <input
            spellCheck={false} value={ctx.repo} placeholder="org/repo" aria-label="GitHub repository"
            onChange={(e) => ctx.setRepo(cleanRepo(e.target.value))}
            className="h-full min-w-0 flex-1 bg-transparent font-mono text-[15px] outline-none placeholder:text-faint"
          />
          {ctx.check.state === "checking" && <LoaderCircle size={16} className="mr-2 animate-spin text-muted" />}
          {ctx.check.state === "found" && <span className="mr-2 flex size-5 items-center justify-center rounded-full bg-ink text-on-ink"><Check size={11} strokeWidth={3} /></span>}
        </div>
        <button onClick={ctx.next} className={GO}>Start <ArrowRight size={16} /></button>
      </div>
      <Link to="/c/demo" viewTransition className="inline-flex items-center gap-1 text-[13px] font-medium text-muted underline-offset-4 hover:text-ink hover:underline">
        or see a campaign first <ArrowUpRight size={14} />
      </Link>
    </div>
  );
}

function FundBar({ ctx }: { ctx: HeroCtx }) {
  const community = ctx.funding === "community";
  return (
    <div className="flex w-full max-w-[860px] flex-col items-center gap-3">
      <div className={BAR}>
        <div className="w-full sm:w-[220px]"><PaySwitch value={ctx.funding} onChange={ctx.setFunding} id="fund" /></div>
        {community && (
          <label className="flex h-12 items-center gap-1 rounded-full bg-sunken px-4" title="A placeholder until pricing is set">
            <span className="text-[12px] text-muted">target</span>
            <span className="ml-1 font-mono text-[14px] text-faint">$</span>
            <input type="number" min={50} step={50} value={ctx.goal} onChange={(e) => ctx.setGoal(Math.max(0, Number(e.target.value)))} className="w-20 bg-transparent font-mono text-[14px] outline-none" />
          </label>
        )}
        <input
          value={ctx.contact} onChange={(e) => ctx.setContact(e.target.value)} placeholder="Quote to: email or Telegram (optional)"
          className="h-12 min-w-0 flex-1 bg-transparent px-4 text-[14px] outline-none placeholder:text-faint"
        />
        <button onClick={ctx.next} disabled={!ctx.fundingOk || !!ctx.opening} className={GO}>
          {ctx.opening ? <><LoaderCircle size={16} className="animate-spin" /> Opening…</> : <>{community ? "Create page" : "Send"} <ArrowRight size={16} /></>}
        </button>
      </div>
      <div className="flex items-center gap-4 text-[13px] text-muted">
        <button onClick={ctx.back} className="inline-flex items-center gap-1.5 hover:text-ink"><ArrowLeft size={13} /> Back</button>
        {ctx.openError ? <span className="max-w-[560px] truncate text-bad" title={ctx.openError}>{ctx.openError}</span>
          : ctx.opening ? <span className="text-ink">{ctx.opening}</span>
          : community && <span>The target is a placeholder until pricing is set.</span>}
      </div>
    </div>
  );
}

function PaySwitch({ value, onChange, id }: { value: Funding; onChange: (f: "self" | "community") => void; id: string }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-[12px] bg-ink/[0.05] p-1">
      {([["self", "I'll pay"], ["community", "Community"]] as const).map(([k, label]) => (
        <button key={k} onClick={() => onChange(k)} aria-pressed={value === k} className={cx("relative h-9 rounded-[9px] text-[13px] font-semibold transition-colors", value === k ? "text-on-ink" : "text-muted hover:text-ink")}>
          {value === k && <motion.span layoutId={`pay-${id}`} className="absolute inset-0 rounded-[9px] bg-ink" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          <span className="relative">{label}</span>
        </button>
      ))}
    </div>
  );
}
