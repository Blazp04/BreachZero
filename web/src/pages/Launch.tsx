/**
 * Request an audit (/launch): the public onboarding for open-source and community projects.
 *
 * The first screen and the funding step are hero screens (launch/hero.tsx): a headline, one
 * command bar, and the chain visual. The steps between are one question per screen, with the
 * answers so far as chips above (click one to change it). It ends on dashboard tiles: the
 * campaign link on black, the money on lime.
 *
 *   start → wallet → repo → brief → funding → done
 *
 * Data is a front-end mock for now (lib/campaigns). The repo is checked against GitHub for real.
 */
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Copy, LoaderCircle, Wallet, Zap } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Cells } from "../components/Charts";
import { FileDrop, type Upload } from "../components/form";
import { cx } from "../components/ui";
import { PageBackdrop } from "../launch/backdrop";
import { PageChrome } from "../launch/chrome";
import { HeroScreen, type HeroCtx } from "../launch/hero";
import { DEFAULT_GOAL_USD, FOCUS_AREAS, campaignUrl, createCampaign, sourceLabel, type Campaign, type Funding, type Source } from "../lib/campaigns";
import { parseRepo, useRepoCheck } from "../lib/github";
import { hasBrowserWallet, shortAddress } from "../lib/publicWallet";
import { openCampaign, requestToCampaign, useFlowWallet } from "../launch/onchain";

const DISPLAY = "font-display font-bold tracking-[-0.04em]";

type Screen = "start" | "wallet" | "repo" | "brief" | "funding" | "done";
const ORDER: Screen[] = ["start", "wallet", "repo", "brief", "funding", "done"];
const STEP_OF: Partial<Record<Screen, number>> = { wallet: 1, repo: 2, brief: 2, funding: 3 };

type Kind = Source["kind"];
const CHAINS = ["Ethereum", "Arbitrum", "Optimism", "Base", "Polygon"];
const isAddress = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s.trim());

export default function Launch() {
  const wallet = useFlowWallet();
  const [screen, setScreen] = useState<Screen>("start");
  const [dir, setDir] = useState(1);

  const [kind, setKind] = useState<Kind>("github");
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("");
  const [files, setFiles] = useState<Upload[]>([]);
  const [chain, setChain] = useState(CHAINS[0]);
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [brief, setBrief] = useState("");
  const [focus, setFocus] = useState<string[]>([]);
  const [funding, setFunding] = useState<Funding | null>(null);
  const [goal, setGoal] = useState(DEFAULT_GOAL_USD);
  const [contact, setContact] = useState("");
  const [created, setCreated] = useState<Campaign | null>(null);
  /** While a campaign is being opened on the escrow: the step it is on. */
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  const check = useRepoCheck(kind === "github" ? repo : "", branch);
  const repoName = parseRepo(repo);
  const projectName =
    name.trim() || (kind === "github" ? (check.state === "found" ? check.fullName : repoName ?? "").split("/")[1] ?? "" : kind === "files" ? (files[0]?.name.replace(/\.sol$/, "") ?? "") : "");

  const codeOk =
    kind === "github" ? !!repoName && check.state !== "missing" && check.state !== "checking" && !(check.state === "found" && check.solFiles === -1)
    : kind === "files" ? files.length > 0
    : isAddress(address) && name.trim().length > 1;
  const fundingOk = funding === "self" || (funding === "community" && goal >= 50);

  const canGo: Record<Screen, boolean> = { start: true, wallet: !!wallet.address && wallet.signedIn, repo: codeOk, brief: true, funding: fundingOk, done: false };

  function go(to: Screen) {
    setDir(ORDER.indexOf(to) >= ORDER.indexOf(screen) ? 1 : -1);
    setScreen(to);
  }
  function next() {
    if (!canGo[screen]) return;
    if (screen === "funding") return submit();
    go(ORDER[ORDER.indexOf(screen) + 1]);
  }
  function back() {
    const i = ORDER.indexOf(screen);
    if (i > 0 && screen !== "done") go(ORDER[i - 1]);
  }

  async function submit() {
    if (!wallet.address || !funding || opening) return;
    const source: Source =
      kind === "github"
        ? { kind, repo: `https://github.com/${check.state === "found" ? check.fullName : repoName}`, branch: check.state === "found" ? check.branch : branch }
        : kind === "files"
          ? { kind, files: files.map((f) => ({ name: f.name, lines: f.content.split("\n").length })) }
          : { kind, chain, address: address.trim() };
    // On the chain, a community campaign is a real request on the escrow: its page and /fund read it from there.
    if (wallet.onchain && wallet.chain && funding === "community") {
      setOpenError(null);
      try {
        const detail = await openCampaign(wallet.api, wallet.chain, {
          title: (projectName.length >= 3 ? projectName : `${projectName || "Project"} audit`).slice(0, 120),
          description: [brief.trim(), focus.length ? `Worried about: ${focus.join(", ")}.` : "", contact.trim() ? `Contact: ${contact.trim()}` : ""].filter(Boolean).join("\n\n").slice(0, 2000),
          repo: source.kind === "github" ? source.repo : source.kind === "address" ? `${source.chain}:${source.address}` : `upload:${projectName || "contracts"}`,
          commit: source.kind === "github" ? source.branch : "",
          target: source.kind === "address" ? source.address : "0x0000000000000000000000000000000000000000",
          goal, minDonation: 1, fundingDays: 30,
        }, setOpening);
        setCreated(requestToCampaign(detail));
        go("done");
      } catch (e) {
        setOpenError(e instanceof Error ? e.message : String(e));
      } finally {
        setOpening(null);
      }
      return;
    }
    setCreated(createCampaign({ owner: wallet.address, projectName, source, brief: brief.trim(), focus, funding, contact: contact.trim(), goalUsd: funding === "community" ? goal : 0, endsAt: null }));
    go("done");
  }

  // The wallet step has nothing else to do once connected: move on, after the check has shown.
  const wasConnected = useRef(!!wallet.address && wallet.signedIn);
  useEffect(() => {
    if (screen === "wallet" && canGo.wallet && !wasConnected.current) {
      const t = setTimeout(() => go("repo"), 650);
      wasConnected.current = true;
      return () => clearTimeout(t);
    }
    wasConnected.current = canGo.wallet;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canGo.wallet]);

  // ↵ continues, esc goes back. Not from inside a textarea or a focused button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("textarea, button, select, a")) return;
      if (e.key === "Enter") next();
      if (e.key === "Escape") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const codeLabel = kind === "github" ? (check.state === "found" ? check.fullName : repoName ?? "") : kind === "files" ? `${files.length} .sol file${files.length === 1 ? "" : "s"}` : shortAddress(address.trim());
  const heroCtx: HeroCtx = {
    repo, setRepo: (v) => { setRepo(v); setBranch(""); }, check, funding, setFunding, goal, setGoal, contact, setContact,
    projectName, next, back, fundingOk, opening, openError,
  };
  const answers: { at: Screen; label: ReactNode }[] = [];
  if (wallet.address && ORDER.indexOf(screen) > 1) answers.push({ at: "wallet", label: <span className="font-mono">{shortAddress(wallet.address)}</span> });
  if (ORDER.indexOf(screen) > 2) answers.push({ at: "repo", label: codeLabel });
  if (ORDER.indexOf(screen) > 3) answers.push({ at: "brief", label: brief.trim() ? "Brief" + (focus.length ? ` · ${focus.length} ${focus.length === 1 ? "worry" : "worries"}` : "") : "No brief: check everything" });

  const hero = screen === "start" || screen === "funding";

  return (
    <PageBackdrop className="flex flex-col">
      <PageChrome step={screen === "start" ? 0 : screen === "done" ? 4 : STEP_OF[screen] ?? 0} onHome={() => go("start")} />

      <main
        className={cx(
          "relative mx-auto w-full flex-1 px-5 lg:px-8",
          screen === "done" ? "max-w-[1080px] pt-32 pb-20"
            // the hero screens fit the window: no scrolling to see the visual
            : hero ? "flex h-dvh max-w-[1200px] flex-col pt-[60px] pb-3"
            : "max-w-[720px] pt-[calc(80px+7vh)] pb-20",
        )}
      >
        {/* the answers so far; each one takes you back to change it */}
        {screen !== "start" && screen !== "done" && screen !== "funding" && (
          <div className="mb-8 flex min-h-8 flex-wrap gap-2">
            <AnimatePresence initial={false}>
              {answers.map((a) => (
                <motion.button
                  key={a.at} layout onClick={() => go(a.at)}
                  initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.2 }}
                  className="inline-flex h-8 items-center gap-2 rounded-full border border-line bg-surface pr-3.5 pl-1.5 text-[12.5px] font-medium transition-colors hover:border-ink"
                  title="Change"
                >
                  <span className="flex size-5 items-center justify-center rounded-full bg-ink text-on-ink"><Check size={11} strokeWidth={3} /></span>
                  {a.label}
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        )}

        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={screen}
            initial={{ opacity: 0, y: dir * 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: dir * -18 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={hero ? "flex min-h-0 flex-1 flex-col" : undefined}
          >
            {screen === "start" && <HeroScreen screen="start" ctx={heroCtx} />}

            {screen === "wallet" && (
              <Question title="Connect your wallet." sub="It identifies you as the requester, and it's shown publicly as the campaign owner.">
                {wallet.address ? (
                  <div className="flex items-center gap-4 rounded-[16px] border border-ink bg-surface px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-ink)]">
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-on-ink"><Check size={16} strokeWidth={3} /></motion.span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[14px]">{wallet.address}</span>
                      <span className="block text-[12.5px] text-muted">
                        {wallet.kind === "demo" ? "Demo wallet: a random address, not a real account" : wallet.signedIn ? "Connected and signed in" : "Connected. Sign a message to prove it's yours (no transaction)."}
                      </span>
                    </span>
                    {wallet.disconnect ? (
                      <button onClick={wallet.disconnect} className="text-[12.5px] font-medium text-muted hover:text-ink">Disconnect</button>
                    ) : !wallet.signedIn ? (
                      <button onClick={() => wallet.connect()} className="h-9 rounded-full bg-ink px-4 text-[13px] font-semibold text-on-ink">Sign in</button>
                    ) : null}
                  </div>
                ) : wallet.onchain ? (
                  <WalletRow
                    icon={<Wallet size={18} />} title={wallet.connecting ? "Loading the wallet…" : "Connect a wallet"}
                    sub="A browser wallet, or one of the local test accounts. You sign in once; nothing is sent."
                    disabled={wallet.connecting} busy={wallet.connecting} onClick={() => wallet.connect()}
                  />
                ) : (
                  <div className="flex flex-col gap-2.5">
                    <WalletRow
                      icon={<Wallet size={18} />} title={wallet.connecting ? "Waiting for your wallet…" : "Browser wallet"}
                      sub={hasBrowserWallet() ? "MetaMask, Rabby, Coinbase Wallet. Only your address is shared." : "No wallet extension found in this browser."}
                      disabled={!hasBrowserWallet() || wallet.connecting} busy={wallet.connecting} onClick={() => wallet.connect("injected")}
                    />
                    <WalletRow icon={<Zap size={18} />} title="Demo wallet" sub="A random address, for trying this page." onClick={() => wallet.connect("demo")} />
                  </div>
                )}
                {wallet.error && <p className="mt-3 text-[13px] text-bad">{wallet.error}</p>}
                <Footer onBack={back} onNext={next} disabled={!canGo.wallet} />
              </Question>
            )}

            {screen === "repo" && (
              <Question
                title={kind === "github" ? "Which repo should we attack?" : kind === "files" ? "Upload the contracts." : "Which contract is deployed?"}
                sub={kind === "github" ? "A public GitHub repository. We look it up as you type." : kind === "files" ? "One or more Solidity files." : "We fetch its verified source from the block explorer before anything starts."}
              >
                {kind === "github" && (
                  <>
                    <BigField prefix="github.com/" invalid={check.state === "missing"}>
                      <input
                        autoFocus spellCheck={false} value={repo}
                        onChange={(e) => { setRepo(e.target.value.replace(/^(https?:\/\/)?(www\.)?github\.com\//, "")); setBranch(""); }}
                        placeholder="org/repo"
                        className="h-full min-w-0 flex-1 bg-transparent font-mono text-[16px] outline-none placeholder:text-faint"
                      />
                      {check.state === "checking" && <LoaderCircle size={17} className="mr-4 animate-spin text-muted" />}
                      {check.state === "found" && check.solFiles !== -1 && (
                        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="mr-4 flex size-6 items-center justify-center rounded-full bg-ink text-on-ink"><Check size={13} strokeWidth={3} /></motion.span>
                      )}
                    </BigField>
                    <div className="mt-3 min-h-[44px]">
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div key={check.state + (check.state === "found" ? check.fullName + check.branch : "")} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                          {check.state === "found" && (
                            <div className="text-[13px]">
                              <span className="font-medium">{check.fullName}</span>
                              {check.description && <span className="text-muted"> · {check.description}</span>}
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 font-mono text-[12px] text-muted">
                                <BranchEdit value={check.branch} onChange={setBranch} />
                                <span className={cx(check.solFiles === 0 && "text-warn", check.solFiles === -1 && "text-bad")}>
                                  {check.solFiles === null ? "Solidity files not counted" : check.solFiles === -1 ? "no such branch" : check.solFiles === 0 ? "no Solidity files on this branch" : `${check.solFiles} Solidity file${check.solFiles === 1 ? "" : "s"}`}
                                </span>
                              </div>
                            </div>
                          )}
                          {check.state === "missing" && <p className="text-[13px] text-bad">Not found, or private. Only public repos for now.</p>}
                          {check.state === "unknown" && <p className="text-[13px] text-muted">Couldn't reach GitHub right now. We check the repo before anything starts.</p>}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </>
                )}
                {kind === "files" && <FileDrop label="Contracts" hint="Vault.sol" files={files} onChange={setFiles} required />}
                {kind === "address" && (
                  <div className="flex flex-col gap-2.5">
                    <BigField invalid={!!address.trim() && !isAddress(address)}>
                      <select value={chain} onChange={(e) => setChain(e.target.value)} className="h-full border-r border-line bg-transparent pr-2 pl-4 text-[14px] outline-none">
                        {CHAINS.map((c) => <option key={c}>{c}</option>)}
                      </select>
                      <input autoFocus spellCheck={false} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="0x…" className="h-full min-w-0 flex-1 bg-transparent px-4 font-mono text-[15px] outline-none placeholder:text-faint" />
                    </BigField>
                    <BigField>
                      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name" className="h-full min-w-0 flex-1 bg-transparent px-4 text-[15px] outline-none placeholder:text-faint" />
                    </BigField>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-x-5 text-[13px] text-muted">
                  {kind !== "github" && <TextLink onClick={() => setKind("github")}>Use a GitHub repo</TextLink>}
                  {kind !== "files" && <TextLink onClick={() => setKind("files")}>{kind === "github" ? "Not on GitHub? Upload .sol files" : "Upload .sol files"}</TextLink>}
                  {kind !== "address" && <TextLink onClick={() => setKind("address")}>Use a deployed address</TextLink>}
                </div>
                <Footer onBack={back} onNext={next} disabled={!codeOk} />
              </Question>
            )}

            {screen === "brief" && (
              <Question title="Anything we should know?" sub="What it does, what changed recently, what worries you. Skip it and we check everything.">
                <textarea
                  autoFocus value={brief} onChange={(e) => setBrief(e.target.value)} rows={5}
                  placeholder="We added a sweep function and an emergency pause last week. Nobody outside the team has looked at it."
                  className="w-full resize-none rounded-[16px] border border-line-strong bg-surface px-5 py-4 text-[15px] leading-relaxed outline-none transition-colors placeholder:text-faint focus:border-ink"
                />
                <div className="mt-5 mb-2.5 text-[13px] font-medium">Specific worries <span className="font-normal text-muted">optional</span></div>
                <div className="flex flex-wrap gap-2">
                  {FOCUS_AREAS.map((a) => {
                    const on = focus.includes(a);
                    return (
                      <button
                        key={a} aria-pressed={on} onClick={() => setFocus((f) => (on ? f.filter((x) => x !== a) : [...f, a]))}
                        className={cx("h-8 rounded-full border px-3.5 text-[12.5px] font-medium transition-colors duration-150", on ? "border-ink bg-ink text-on-ink" : "border-line-strong bg-surface text-ink-2 hover:border-ink")}
                      >
                        {a}
                      </button>
                    );
                  })}
                </div>
                <Footer onBack={back} onNext={next} label={brief.trim() || focus.length ? "Continue" : "Skip"} />
              </Question>
            )}

            {screen === "funding" && <HeroScreen screen="fund" ctx={heroCtx} />}

            {screen === "done" && created && <Done c={created} onchain={wallet.onchain && created.funding === "community"} />}
          </motion.div>
        </AnimatePresence>
      </main>

    </PageBackdrop>
  );
}

/* ------------------------------------------------------------------ the end: dashboard tiles */

function Done({ c, onchain }: { c: Campaign; onchain: boolean }) {
  const [copied, setCopied] = useState(false);
  const url = campaignUrl(c.id);
  const community = c.funding === "community";
  return (
    <>
      <h1 className={cx(DISPLAY, "text-[44px] leading-[0.98] sm:text-[58px]")}>
        {community ? "Your campaign page is ready." : "Request sent."}
        <span className="block text-faint">{community ? "Now share it." : "We'll be in touch with a quote."}</span>
      </h1>

      <div className="mt-9 grid grid-cols-1 gap-3 lg:grid-cols-12">
        <section className="flex min-h-[236px] flex-col justify-between rounded-(--radius-card) bg-ink p-7 text-on-ink lg:col-span-7">
          <span className="text-[12.5px] font-semibold text-on-ink/60">{community ? "Campaign page" : "Request"}</span>
          <div className="my-6 min-w-0">
            <div className={cx(DISPLAY, "truncate text-[30px] leading-[1.05] sm:text-[36px]")}>{community ? `Help audit ${c.projectName}` : c.projectName}</div>
            <p className="mt-2 truncate font-mono text-[13px] text-on-ink/60">{community ? url : sourceLabel(c.source)}</p>
          </div>
          {community ? (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => { navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-on-brand transition-colors hover:bg-brand-strong"
              >
                {copied ? <Check size={16} strokeWidth={2.5} /> : <Copy size={16} />} {copied ? "Copied" : "Copy link"}
              </button>
              <Link to={`/c/${c.id}`} className="inline-flex h-11 items-center gap-2 rounded-full border border-on-ink/25 px-5 text-[14px] font-semibold transition-colors hover:border-on-ink">
                Open page <ArrowUpRight size={16} />
              </Link>
            </div>
          ) : (
            <p className="text-[13px] text-on-ink/60">Sent from <span className="font-mono text-on-ink">{shortAddress(c.owner)}</span>{c.contact ? <> · reply to <span className="text-on-ink">{c.contact}</span></> : " · no contact given, we can only reach your wallet"}</p>
          )}
        </section>

        <section className="flex min-h-[236px] flex-col justify-between rounded-(--radius-card) bg-brand p-7 text-on-brand lg:col-span-5">
          <span className="text-[12.5px] font-semibold">{community ? "Raised" : "Quote"}</span>
          <div className={cx(DISPLAY, "my-3 leading-[0.9] tracking-[-0.06em]", community ? "text-[88px]" : "text-[64px]")}>{community ? "$0" : "Pending"}</div>
          <div>
            {community && <Cells items={Array.from({ length: 24 }, () => null)} height={26} gap={3} radius={5} track="color-mix(in srgb, var(--color-on-brand) 14%, transparent)" />}
            <p className="mt-3 text-[12.5px] font-medium">
              {community ? `of a $${c.goalUsd.toLocaleString()} target, a placeholder until pricing is set` : "Pricing isn't set yet. Nothing is charged now."}
            </p>
          </div>
        </section>

        <section className="rounded-(--radius-card) bg-surface p-7 lg:col-span-12">
          <div className="text-[15px] font-bold tracking-[-0.01em] font-display">What happens next</div>
          <ol className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-3">
            {(community
              ? ["Share the link. Anyone can connect a wallet and chip in from $5.", "Every donation appears on the page with its wallet address and transaction.", "When the target is reached, we confirm the final price with you, then the attack starts."]
              : ["We read the code and your brief.", "We send a quote" + (c.contact ? ` to ${c.contact}.` : "."), "Once it's paid, the attack starts and you can watch it live."]
            ).map((t, i) => (
              <li key={i}>
                <span className="font-mono text-[12px] text-faint">0{i + 1}</span>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{t}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <p className="mt-5 text-[12.5px] text-muted">
        {onchain
          ? <>Opened on the escrow: donations are held there, not by BreachZero. It's also listed under <Link to="/fund" className="underline underline-offset-2 hover:text-ink">Fund</Link>.</>
          : <>Preview build: requests are kept in this browser only, so {community ? "the link doesn't open on other devices" : "nobody receives this request"} yet.</>}
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ bits */


function Question({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <>
      <h1 className={cx(DISPLAY, "text-[36px] leading-[1.02] sm:text-[46px]")}>{title}</h1>
      <p className="mt-3 mb-8 text-[14.5px] text-muted">{sub}</p>
      {children}
    </>
  );
}

function PrimaryButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      onClick={onClick} disabled={disabled}
      className="inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-semibold text-on-brand transition-colors hover:bg-brand-strong disabled:opacity-40"
    >
      {children} <ArrowRight size={17} strokeWidth={2.25} />
    </button>
  );
}

function Footer({ onBack, onNext, disabled, label = "Continue" }: { onBack: () => void; onNext: () => void; disabled?: boolean; label?: string }) {
  return (
    <div className="mt-10 flex items-center gap-5">
      <PrimaryButton onClick={onNext} disabled={disabled}>{label}</PrimaryButton>
      <span className="hidden font-mono text-[12px] text-faint sm:inline">press ↵</span>
      <button onClick={onBack} className="ml-auto inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink">
        <ArrowLeft size={14} /> Back
      </button>
    </div>
  );
}

function BigField({ prefix, invalid, children }: { prefix?: string; invalid?: boolean; children: ReactNode }) {
  return (
    <div className={cx("flex h-14 items-center overflow-hidden rounded-[16px] border bg-surface transition-colors focus-within:border-ink", invalid ? "border-bad" : "border-line-strong")}>
      {prefix && <span className="pr-1 pl-4 font-mono text-[15px] text-faint select-none">{prefix}</span>}
      {children}
    </div>
  );
}

function WalletRow({ icon, title, sub, onClick, disabled, busy }: { icon: ReactNode; title: string; sub: string; onClick: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <button
      onClick={onClick} disabled={disabled}
      className="group flex items-center gap-4 rounded-[16px] border border-line bg-surface px-5 py-4 text-left transition-colors duration-150 hover:border-ink disabled:opacity-50 disabled:hover:border-line"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sunken transition-colors group-hover:bg-ink group-hover:text-on-ink group-disabled:bg-sunken group-disabled:text-ink">
        {busy ? <LoaderCircle size={18} className="animate-spin" /> : icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="block text-[13px] text-muted">{sub}</span>
      </span>
      <ArrowRight size={17} className="text-faint transition-colors group-hover:text-ink" />
    </button>
  );
}

function BranchEdit({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [edit, setEdit] = useState(false);
  if (edit)
    return (
      <input
        autoFocus defaultValue={value}
        onBlur={(e) => { onChange(e.target.value.trim()); setEdit(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); (e.target as HTMLInputElement).blur(); } }}
        className="h-6 w-32 rounded-[6px] border border-line-strong bg-surface px-1.5 text-[12px] text-ink outline-none focus:border-ink"
      />
    );
  return (
    <button onClick={() => setEdit(true)} className="hover:text-ink" title="Change branch">
      branch {value} <span className="underline underline-offset-2">change</span>
    </button>
  );
}

function TextLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button onClick={onClick} className="underline-offset-4 hover:text-ink hover:underline">{children}</button>;
}
