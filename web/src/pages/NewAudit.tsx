import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, FileCode2, Play, Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, CodeBlock, ErrorNote, Skeleton, cx } from "../components/ui";
import { api, useApi, type RunMode, type Sample, type SystemInfo } from "../lib/api";

type Upload = { name: string; content: string };

export default function NewAudit() {
  const nav = useNavigate();
  const samples = useApi<Sample[]>("/api/samples");
  const sys = useApi<SystemInfo>("/api/system");
  const [source, setSource] = useState<string>("community-vault"); // sample id or "upload"
  const [contracts, setContracts] = useState<Upload[]>([]);
  const [tests, setTests] = useState<Upload[]>([]);
  const [mode, setMode] = useState<RunMode | null>(null);
  const [depth, setDepth] = useState<"quick" | "standard">("quick");
  const [rounds, setRounds] = useState(3);
  const [showSource, setShowSource] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sample = samples.data?.find((s) => s.id === source) ?? null;
  const aiReady = !!sys.data?.ai.configured;
  const playbook = !!sample?.has_playbook;
  const available: Record<RunMode, boolean> = { ai: aiReady, scripted: playbook, tools: true };

  // Pick the richest mode that can actually run, and move off a mode that stops being available.
  useEffect(() => {
    if (!sys.data || !samples.data) return;
    if (mode === null || !available[mode]) setMode(aiReady ? "ai" : playbook ? "scripted" : "tools");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sys.data, samples.data, source]);

  const acc = sys.data?.acceptance;
  const std = { fuzz: acc?.fuzzing?.budget_seconds ?? 60, myth: acc?.mythril?.timeout_seconds ?? 120 };
  const ready = mode !== null && (source !== "upload" || contracts.length > 0);

  async function start() {
    if (!mode) return;
    setBusy(true);
    setError(null);
    try {
      const body = source === "upload" ? { contracts, tests, mode, depth, max_iterations: rounds } : { sample: source, mode, depth, max_iterations: rounds };
      const res = await api.post<{ run_id: string }>("/api/runs", body);
      nav(`/audits/${res.run_id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[860px]">
      <Link to="/audits" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft size={14} /> Audits
      </Link>
      <div className="label-micro mb-1.5">New audit</div>
      <h1 className="text-[24px] leading-8 font-medium tracking-[-0.02em]">Put a contract under attack</h1>
      <p className="mt-1 mb-8 text-[13.5px] text-muted">The contract is built, deployed and attacked on a local sandbox chain. Nothing leaves this machine except calls to the model when AI agents are on.</p>

      <Step n={1} title="Contract">
        {!samples.data ? (
          <div className="grid grid-cols-3 gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[104px] rounded-xl" />)}</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {samples.data.map((s) => (
              <Choice key={s.id} selected={source === s.id} onClick={() => setSource(s.id)} title={s.name} tag="Sample">
                {s.summary} {s.note}
              </Choice>
            ))}
            <Choice selected={source === "upload"} onClick={() => setSource("upload")} title="Your own contract" tag="Upload" icon={<Upload size={15} />}>
              One or more Solidity files, with optional Foundry tests of the intended behaviour.
            </Choice>
          </div>
        )}
        <AnimatePresence initial={false} mode="wait">
          {source === "upload" ? (
            <motion.div key="up" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FileDrop label="Contracts" hint="Vault.sol" files={contracts} onChange={setContracts} required />
              <FileDrop label="Intended-behaviour tests" hint="Vault.t.sol, optional" files={tests} onChange={setTests} />
            </motion.div>
          ) : sample ? (
            <motion.div key={sample.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3">
              <button onClick={() => setShowSource((v) => !v)} className="inline-flex items-center gap-1.5 text-[12.5px] text-muted hover:text-ink">
                <FileCode2 size={13} /> {showSource ? "Hide" : "View"} {sample.file} · {sample.lines} lines{sample.has_tests ? " · intended-behaviour tests included" : ""}
              </button>
              {showSource && <div className="mt-3"><CodeBlock code={sample.source} maxHeight={300} /></div>}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </Step>

      <Step n={2} title="Who does the work">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Choice
            selected={mode === "ai"} disabled={!aiReady} onClick={() => setMode("ai")} title="AI agents"
            note={!aiReady ? "Set ANTHROPIC_API_KEY on the server to enable" : undefined}
          >
            Claude audits the contract, proves each finding with a test, fixes the source and re-audits the fix.
          </Choice>
          <Choice
            selected={mode === "scripted"} disabled={!playbook} onClick={() => setMode("scripted")} title="Scripted playbook"
            note={!playbook ? "Only for the CommunityVault sample" : undefined}
          >
            Agent steps written in advance for this sample. Every build, tool run, test and evidence check is real. No API key.
          </Choice>
          <Choice selected={mode === "tools"} onClick={() => setMode("tools")} title="Tools only">
            Slither, Mythril and your tests. Results are listed as suspected: nothing is validated or fixed.
          </Choice>
        </div>
      </Step>

      <Step n={3} title="How deep">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="inline-flex rounded-lg border border-line-strong bg-surface p-0.5">
            {(["quick", "standard"] as const).map((d) => (
              <button
                key={d} onClick={() => setDepth(d)}
                className={cx("relative h-8 rounded-md px-3.5 text-[13px] font-medium transition-colors", depth === d ? "text-on-ink" : "text-muted hover:text-ink")}
              >
                {depth === d && <motion.span layoutId="depth" className="absolute inset-0 rounded-md bg-ink" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                <span className="relative">{d === "quick" ? "Quick" : "Standard"}</span>
              </button>
            ))}
          </div>
          <span className="text-[13px] text-muted">
            {depth === "quick" ? "Fuzzing 10s and Mythril 30s per version. About two minutes for a sample." : `Fuzzing ${std.fuzz}s and Mythril ${std.myth}s per version, from config/acceptance.yaml.`}
          </span>
        </div>
        {mode !== "tools" && (
          <label className="mt-4 flex items-center gap-3 text-[13px] text-muted">
            Stop after
            <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))} className="h-8 rounded-lg border border-line-strong bg-surface px-2 text-[13px] text-ink">
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            remediation {rounds === 1 ? "round" : "rounds"} if the criteria are still not met
          </label>
        )}
      </Step>

      {error && <div className="mb-5"><ErrorNote>{error}</ErrorNote></div>}
      <div className="flex items-center gap-4 border-t border-line pt-6">
        <Button variant="primary" onClick={start} disabled={!ready || busy} icon={<Play size={14} fill="currentColor" />} className="h-10 px-5">
          {busy ? "Starting" : "Start audit"}
        </Button>
        <span className="text-[12.5px] text-muted">
          {source === "upload" && contracts.length === 0 ? "Add at least one Solidity file to start." : "You will see the audit live as it runs."}
        </span>
      </div>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mb-9">
      <div className="mb-3.5 flex items-center gap-2.5">
        <span className="font-mono text-[12px] text-faint">0{n}</span>
        <h2 className="text-[15px] font-medium">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Choice({ selected, disabled, onClick, title, tag, note, icon, children }: {
  selected: boolean; disabled?: boolean; onClick: () => void; title: string; tag?: string; note?: string; icon?: ReactNode; children: ReactNode;
}) {
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} aria-pressed={selected}
      className={cx(
        "relative flex flex-col rounded-[12px] border bg-surface px-4 py-3.5 text-left transition-colors duration-150",
        selected ? "border-ink shadow-[inset_0_0_0_1px_var(--color-ink)]" : "border-line hover:border-line-strong",
        disabled && "!cursor-not-allowed !bg-sunken opacity-55 hover:!border-line",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[14px] font-medium">{icon}{title}</span>
        {selected ? (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="flex size-[18px] items-center justify-center rounded-full bg-ink text-on-ink">
            <Check size={11} strokeWidth={3} />
          </motion.span>
        ) : tag ? (
          <span className="label-micro">{tag}</span>
        ) : null}
      </span>
      <span className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{children}</span>
      {note && <span className="mt-2 text-[12px] font-medium text-warn">{note}</span>}
    </button>
  );
}

function FileDrop({ label, hint, files, onChange, required }: { label: string; hint: string; files: Upload[]; onChange: (f: Upload[]) => void; required?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  async function add(list: FileList | null) {
    if (!list) return;
    const read = await Promise.all([...list].filter((f) => f.name.endsWith(".sol")).map(async (f) => ({ name: f.name, content: await f.text() })));
    onChange([...files.filter((f) => !read.some((r) => r.name === f.name)), ...read]);
  }
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
      className={cx("rounded-[12px] border border-dashed px-4 py-3.5 transition-colors", over ? "border-ink bg-sunken" : "border-line-strong bg-surface")}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium">{label}{required && <span className="text-bad"> *</span>}</div>
          <div className="text-[12px] text-muted">Drop .sol files or browse · {hint}</div>
        </div>
        <Button size="sm" onClick={() => input.current?.click()}>Browse</Button>
        <input ref={input} type="file" accept=".sol" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      {files.length > 0 && (
        <ul className="mt-3 space-y-1">
          {files.map((f) => (
            <li key={f.name} className="flex items-center justify-between rounded-lg bg-sunken px-2.5 py-1.5 font-mono text-[12px]">
              <span className="truncate">{f.name}</span>
              <span className="flex items-center gap-2 text-muted">
                {f.content.split("\n").length} lines
                <button onClick={() => onChange(files.filter((x) => x.name !== f.name))} aria-label={`Remove ${f.name}`} className="rounded p-0.5 hover:bg-ink/10 hover:text-ink">
                  <X size={12} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
