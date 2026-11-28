/**
 * Public community-funding campaign for an audit (/c/:id): the page a project shares.
 *
 * The tank on the right fills with water up to the share of the goal raised; every donation makes a
 * splash. Visitors connect a wallet and donate from $5. Every donation is listed with its address
 * and transaction, for transparency.
 */
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Check, Clock, FolderGit2, LoaderCircle, ScanSearch, ShieldCheck, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AnimatedMark, Wordmark } from "../components/Brand";
import { AddressDot, ConnectDialog, WalletButton } from "../components/WalletConnect";
import { Waves } from "../components/Waves";
import { cx } from "../components/ui";
import { donate, raised, sourceLabel, useCampaign, type Campaign as CampaignT } from "../lib/campaigns";
import { shortAddress, useWallet } from "../lib/wallet";

const AMOUNTS = [5, 25, 100];

export default function Campaign() {
  const { id } = useParams();
  const c = useCampaign(id);
  const wallet = useWallet();
  const [connectOpen, setConnectOpen] = useState(false);
  const [amount, setAmount] = useState(5);
  const [custom, setCustom] = useState("");
  const [pending, setPending] = useState<number | null>(null); // amount waiting for a wallet connection
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [splash, setSplash] = useState(0);
  const [thanks, setThanks] = useState<{ key: number; amount: number } | null>(null);

  const value = custom ? Math.max(0, Math.floor(Number(custom) || 0)) : amount;

  async function send(v: number) {
    if (!c || !wallet.address || v < 1) return;
    setSending(true);
    setError(null);
    try {
      await donate(c.id, wallet.address, v);
      setSplash((s) => s + 1);
      setThanks({ key: Date.now(), amount: v });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  function onDonate() {
    if (!wallet.address) {
      setPending(value);
      setConnectOpen(true);
      return;
    }
    send(value);
  }

  // Finish a donation that was waiting for the wallet to connect.
  useEffect(() => {
    if (wallet.address && pending !== null) {
      const v = pending;
      setPending(null);
      send(v);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet.address]);

  useEffect(() => {
    if (!thanks) return;
    const t = setTimeout(() => setThanks(null), 2600);
    return () => clearTimeout(t);
  }, [thanks]);

  if (!c) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0b0c] px-6 text-center text-white">
        <AnimatedMark size={64} tight once />
        <h1 className="mt-6 text-[26px] font-bold tracking-[-0.03em]">Campaign not found</h1>
        <p className="mt-2 max-w-sm text-[14px] text-white/55">The link may be mistyped, or the campaign was created in another browser (campaigns are stored locally until the back end lands).</p>
        <Link to="/launch" className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-[13.5px] font-semibold text-on-brand">
          Start a campaign <ArrowRight size={15} />
        </Link>
      </div>
    );
  }

  const total = raised(c);
  const pct = c.goalUsd > 0 ? total / c.goalUsd : 0;
  const funded = pct >= 1;
  const donors = new Set(c.donations.map((d) => d.from.toLowerCase())).size;
  const daysLeft = c.endsAt ? Math.max(0, Math.ceil((c.endsAt - Date.now()) / 86400_000)) : null;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0b0b0c] text-white">
      {/* ambient glow */}
      <div className="pointer-events-none absolute -top-40 left-1/3 size-[620px] rounded-full bg-brand/[0.07] blur-[120px]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:24px_24px]" />

      <header className="relative z-20 mx-auto flex max-w-[1240px] items-center justify-between px-5 py-5 lg:px-8">
        <Link to="/launch" className="flex items-center gap-2.5">
          <AnimatedMark size={24} tight once label="BreachZero" />
          <Wordmark className="hidden text-[12.5px] tracking-[0.2em] sm:inline" />
        </Link>
        <WalletButton dark onConnect={() => setConnectOpen(true)} />
      </header>

      <main className="relative z-10 mx-auto grid max-w-[1240px] gap-8 px-5 pt-4 pb-20 lg:grid-cols-[1fr_440px] lg:gap-12 lg:px-8 lg:pt-10">
        {/* ------------------------------------------------ left: story + donate */}
        <div className="order-2 min-w-0 lg:order-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cx("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold", funded ? "bg-brand text-on-brand" : "bg-white/10 text-white")}>
              {funded ? <Check size={12} strokeWidth={3} /> : <span className="size-1.5 animate-pulse rounded-full bg-brand" />}
              {funded ? "Funded: audit queued" : "Community audit campaign"}
            </span>
            {daysLeft !== null && !funded && (
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-white/12 px-2.5 text-[11.5px] text-white/70">
                <Clock size={12} /> {daysLeft} day{daysLeft === 1 ? "" : "s"} left
              </span>
            )}
          </div>

          <h1 className="mt-5 text-[44px] leading-[1] font-bold tracking-[-0.045em] sm:text-[64px]">
            Help audit <span className="text-brand">{c.projectName}</span>
          </h1>
          <p className="mt-4 max-w-[600px] text-[15px] leading-relaxed text-white/65">
            AI attackers will try to break this contract inside an isolated sandbox. Every finding has to come with a working exploit test, and every fix gets attacked again.
          </p>

          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-white/60">
            <span className="inline-flex items-center gap-1.5">
              {c.source.kind === "github" ? <FolderGit2 size={14} /> : <ScanSearch size={14} />}
              {c.source.kind === "github" ? (
                <a href={c.source.repo} target="_blank" rel="noreferrer" className="font-mono text-white/85 underline-offset-4 hover:underline">{sourceLabel(c.source)}</a>
              ) : (
                <span className="font-mono text-white/85">{sourceLabel(c.source)}</span>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <AddressDot address={c.owner} size={14} /> by <span className="font-mono text-white/85">{shortAddress(c.owner)}</span>
            </span>
          </div>

          {/* raised */}
          <div className="mt-10 flex items-end gap-4">
            <div className="figure text-[56px] text-white sm:text-[72px]">
              $<Counter value={total} />
            </div>
            <div className="pb-2 text-[14px] text-white/55">
              raised of <span className="font-semibold text-white">${c.goalUsd.toLocaleString()}</span> target
              <div className="flex items-center gap-1.5"><Users size={13} /> {donors} donor{donors === 1 ? "" : "s"} · target is a placeholder until pricing is set</div>
            </div>
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
            <motion.div className="h-full rounded-full bg-brand shadow-[0_0_18px_rgba(197,248,42,0.6)]" initial={{ width: 0 }} animate={{ width: `${Math.min(100, pct * 100)}%` }} transition={{ type: "spring", stiffness: 60, damping: 16 }} />
          </div>

          {/* donate */}
          <div className="relative mt-8 rounded-[24px] border border-white/10 bg-white/[0.035] p-5 backdrop-blur-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[17px] font-bold tracking-[-0.01em]">Chip in</h2>
              <span className="text-[12px] text-white/45">Listed below with your wallet address</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {AMOUNTS.map((a) => (
                <motion.button
                  key={a} whileTap={{ scale: 0.94 }}
                  onClick={() => { setAmount(a); setCustom(""); }}
                  className={cx(
                    "h-14 rounded-2xl border text-[18px] font-bold tracking-[-0.02em] transition-colors",
                    !custom && amount === a ? "border-brand bg-brand text-on-brand" : "border-white/12 bg-white/[0.04] hover:border-white/40",
                  )}
                >
                  ${a}
                </motion.button>
              ))}
              <div className={cx("relative h-14 rounded-2xl border transition-colors", custom ? "border-brand" : "border-white/12 bg-white/[0.04]")}>
                <span className="absolute top-1/2 left-3 -translate-y-1/2 text-[16px] font-bold text-white/50">$</span>
                <input
                  inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))} placeholder="Other"
                  className="size-full rounded-2xl bg-transparent pr-2 pl-7 text-[16px] font-bold outline-none placeholder:text-[13px] placeholder:font-medium placeholder:text-white/40"
                />
              </div>
            </div>
            <motion.button
              whileHover={{ scale: sending ? 1 : 1.01 }}
              whileTap={{ scale: 0.98 }}
              onClick={onDonate}
              disabled={sending || value < 1}
              className="group relative mt-4 flex h-14 w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-brand text-[16px] font-bold text-on-brand transition-colors hover:bg-brand-strong disabled:opacity-60"
            >
              <span className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-20deg] bg-white/40 opacity-0 transition-all duration-700 group-hover:left-[110%] group-hover:opacity-100" />
              {sending ? (
                <>
                  <LoaderCircle size={18} className="animate-spin" /> Confirming in wallet…
                </>
              ) : wallet.address ? (
                <>Donate ${value}</>
              ) : (
                <>Connect wallet & donate ${value}</>
              )}
            </motion.button>
            {error && <p className="mt-3 text-[12.5px] text-[#ff9c9e]">{error}</p>}

            <AnimatePresence>
              {thanks && (
                <motion.div
                  key={thanks.key}
                  initial={{ opacity: 0, y: 10, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }}
                  className="absolute inset-x-5 -top-5 flex items-center justify-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-ink shadow-pop sm:inset-x-auto sm:right-6"
                >
                  <Check size={15} className="text-ok" strokeWidth={3} /> Thank you! ${thanks.amount} added to the pool
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* brief */}
          <section className="mt-10">
            <h2 className="mb-3 text-[17px] font-bold tracking-[-0.01em]">From the team</h2>
            {c.brief ? <p className="max-w-[640px] text-[14.5px] leading-relaxed whitespace-pre-line text-white/75">{c.brief}</p> : <p className="text-[14px] text-white/45">No brief given.</p>}
            {c.focus.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {c.focus.map((f) => (
                  <span key={f} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/12 px-3 text-[12px] text-white/80">
                    <ShieldCheck size={12} className="text-brand" /> {f}
                  </span>
                ))}
              </div>
            )}
          </section>

          <Donors c={c} />
        </div>

        {/* ------------------------------------------------ right: the tank */}
        <div className="order-1 lg:order-2">
          <div className="lg:sticky lg:top-8">
            <Tank pct={pct} splash={splash} thanks={thanks} />
          </div>
        </div>
      </main>

      <ConnectDialog open={connectOpen} onClose={() => { setConnectOpen(false); if (!wallet.address) setPending(null); }} title="Connect to donate">
        Donations are sent from your wallet and listed publicly on this page.
      </ConnectDialog>
    </div>
  );
}

/* ------------------------------------------------------------------ tank */

function Tank({ pct, splash, thanks }: { pct: number; splash: number; thanks: { key: number; amount: number } | null }) {
  const shown = Math.min(999, Math.round(pct * 100));
  const water = Math.max(3.5, Math.min(100, pct * 100)); // same floor as the Waves level
  return (
    <div className="relative h-[340px] overflow-hidden rounded-[32px] border border-white/10 bg-[#0f1110] shadow-[inset_0_0_80px_rgba(0,0,0,0.6)] sm:h-[460px] lg:h-[calc(100vh-140px)] lg:max-h-[720px] lg:min-h-[480px]">
      {/* scale marks */}
      <div className="pointer-events-none absolute inset-y-6 left-5 z-10 flex flex-col justify-between font-mono text-[10px] text-white/30">
        {[100, 75, 50, 25, 0].map((m) => (
          <span key={m} className="flex items-center gap-2"><span className="h-px w-3 bg-white/25" />{m}%</span>
        ))}
      </div>

      <Waves level={pct} splash={splash} className="absolute inset-0 size-full" />

      {/* glass highlight */}
      <div className="pointer-events-none absolute inset-y-0 right-8 w-10 bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />

      {/* The figure twice: white above the waterline, ink below it, split where the water sits. */}
      {(["above", "below"] as const).map((part) => (
        <motion.div
          key={part}
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center"
          initial={false}
          animate={{ clipPath: part === "above" ? `inset(0% 0% ${water}% 0%)` : `inset(${100 - water}% 0% 0% 0%)` }}
          transition={{ type: "spring", stiffness: 40, damping: 12 }}
        >
          <div className={cx("figure text-[96px] sm:text-[120px]", part === "above" ? "text-white" : "text-ink")}>
            <Counter value={shown} />%
          </div>
          <div className={cx("mt-1 font-mono text-[11px] tracking-[0.2em] uppercase", part === "above" ? "text-white/70" : "text-ink/70")}>funded</div>
        </motion.div>
      ))}

      <AnimatePresence>
        {thanks && (
          <motion.div
            key={thanks.key}
            className="pointer-events-none absolute bottom-16 left-1/2 z-20 -translate-x-1/2 rounded-full bg-white px-4 py-1.5 text-[20px] font-bold text-ink shadow-pop"
            initial={{ y: 0, opacity: 0, scale: 0.6 }} animate={{ y: -220, opacity: [0, 1, 1, 0], scale: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 2.2, ease: "easeOut" }}
          >
            +${thanks.amount}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ donors */

function Donors({ c }: { c: CampaignT }) {
  const [all, setAll] = useState(false);
  const list = all ? c.donations : c.donations.slice(0, 8);
  const top = c.donations.reduce((m, d) => Math.max(m, d.amountUsd), 0);
  return (
    <section className="mt-12">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold tracking-[-0.01em]">Donations</h2>
        <span className="text-[12px] text-white/45">Every address and transaction, in the open</span>
      </div>
      {c.donations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 px-5 py-10 text-center text-[13.5px] text-white/50">No donations yet. Be the first to fill the tank.</div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-white/10">
          <AnimatePresence initial={false}>
            {list.map((d) => (
              <motion.div
                key={d.tx}
                layout
                initial={{ opacity: 0, height: 0, backgroundColor: "rgba(197,248,42,0.25)" }}
                animate={{ opacity: 1, height: "auto", backgroundColor: "rgba(197,248,42,0)" }}
                transition={{ duration: 0.5, backgroundColor: { duration: 2 } }}
                className="border-b border-white/[0.07] last:border-0"
              >
                <div className="flex items-center gap-3 px-4 py-3 text-[13px]">
                  <AddressDot address={d.from} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-mono text-white/90" title={d.from}>
                      {shortAddress(d.from)}
                      {d.amountUsd === top && top >= 100 && <span className="rounded bg-brand px-1.5 text-[9.5px] font-bold text-on-brand">TOP</span>}
                    </div>
                    <div className="font-mono text-[11px] text-white/35" title={d.tx}>tx {d.tx.slice(0, 10)}…{d.tx.slice(-6)}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-white">${d.amountUsd.toLocaleString()}</div>
                    <div className="text-[11px] text-white/40">{ago(d.at)}</div>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      {c.donations.length > 8 && (
        <button onClick={() => setAll((a) => !a)} className="mt-3 text-[13px] text-white/60 hover:text-white">
          {all ? "Show fewer" : `Show all ${c.donations.length}`}
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ helpers */

function Counter({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = value.toLocaleString();
      from.current = value;
      return;
    }
    const ctl = animate(from.current, value, {
      duration: 1.2,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        el.textContent = Math.round(v).toLocaleString();
      },
    });
    from.current = value;
    return () => ctl.stop();
  }, [value, reduce]);
  return <span ref={ref}>0</span>;
}

function ago(t: number): string {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
