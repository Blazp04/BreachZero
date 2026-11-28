import { Eye, FastForward, Play, RotateCcw, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Card, Drawer, Empty, ErrorNote, PageHeader, Skeleton, cx } from "../components/ui";
import { api, useApi, type Alert, type MonitorSession } from "../lib/api";
import { plural, relTime } from "../lib/format";
import { useEventFeed } from "../lib/useRunFeed";
import { buildView, initialMon, reduceMon, type MonState } from "../monitor/model";
import { Story } from "../monitor/Story";

/* ------------------------------------------------------------------ page */
export default function Monitor() {
  const { id } = useParams();
  const nav = useNavigate();
  const sessions = useApi<MonitorSession[]>("/api/monitor/sessions", 4000);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);
  const selected = id ?? sessions.data?.[0]?.id ?? null;
  const drillRunning = !!sessions.data?.some((s) => s.kind === "drill" && s.status === "running");

  async function drill() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ id: string }>("/api/monitor/drill");
      await sessions.reload();
      nav(`/monitoring/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Monitoring"
        actions={
          <>
            <Button icon={<Eye size={15} />} onClick={() => setWatchOpen(true)}>Watch a contract</Button>
            <Button variant="primary" icon={<Play size={13} fill="currentColor" />} onClick={drill} disabled={busy || drillRunning}>
              {drillRunning ? "Drill running" : "Run sandbox drill"}
            </Button>
          </>
        }
      />
      {error && <div className="mb-5"><ErrorNote>{error}</ErrorNote></div>}
      {sessions.error && !sessions.data && <ErrorNote>Sessions could not be loaded: {sessions.error}</ErrorNote>}
      {!sessions.data && !sessions.error && <Skeleton className="h-40 rounded-2xl" />}
      {sessions.data && sessions.data.length === 0 && (
        <Card>
          <Empty title="Nothing is being watched" action={<Button variant="primary" onClick={drill} disabled={busy}>Run sandbox drill</Button>}>
            The drill deploys the demo vault to a local chain, sends normal traffic, then several suspicious patterns, so you can see what the monitor raises.
          </Empty>
        </Card>
      )}
      {sessions.data && selected && (
        <Session key={selected} id={selected} sessions={sessions.data} onPick={(s) => nav(`/monitoring/${s}`)} onChanged={sessions.reload} />
      )}
      <WatchDrawer open={watchOpen} onClose={() => setWatchOpen(false)} onStarted={(sid) => { setWatchOpen(false); sessions.reload(); nav(`/monitoring/${sid}`); }} />
    </div>
  );
}

function Session({ id, sessions, onPick, onChanged }: { id: string; sessions: MonitorSession[]; onPick: (id: string) => void; onChanged: () => void }) {
  const meta = sessions.find((s) => s.id === id);
  const detail = useApi<{ summary: MonitorSession; alerts: Alert[] }>(`/api/monitor/sessions/${id}`);
  const feed = useEventFeed<MonState>(`/api/monitor/sessions/${id}`, initialMon, reduceMon);

  useEffect(() => {
    if (feed.playback === "still") {
      detail.reload();
      onChanged();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed.playback]);

  const summary = detail.data?.summary ?? meta;
  if (!summary) return detail.error ? <ErrorNote>This session could not be loaded: {detail.error}</ErrorNote> : <Skeleton className="h-40 rounded-2xl" />;

  const v = buildView(id, summary, feed.state, detail.data?.alerts, feed.playback, feed.hasEvents);

  const controls = (
    <>
      {feed.playback === "replay" && <Button size="sm" icon={<FastForward size={13} />} onClick={feed.skip}>Skip to the end</Button>}
      {feed.canReplay && <Button size="sm" icon={<RotateCcw size={13} />} onClick={feed.replay}>Replay</Button>}
      {feed.playback === "live" && summary.kind === "watch" && (
        <Button size="sm" icon={<Square size={11} fill="currentColor" />} onClick={() => api.post(`/api/monitor/sessions/${id}/stop`).catch(() => {})}>Stop</Button>
      )}
      {sessions.length > 1 && (
        <select value={id} onChange={(e) => onPick(e.target.value)} className="h-7.5 max-w-[250px] rounded-[8px] border border-line-strong bg-surface px-2 text-[12.5px] text-ink" aria-label="Session">
          {sessions.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title} · {x.started_at ? relTime(x.started_at) : "earlier"} · {plural(x.alerts_total, "alert")}
            </option>
          ))}
        </select>
      )}
    </>
  );

  return (
    <div>
      {summary.error && <div className="mb-3"><ErrorNote>{summary.error}</ErrorNote></div>}
      <Story v={v} controls={controls} />
    </div>
  );
}

/* ------------------------------------------------------------------ watch form */
function WatchDrawer({ open, onClose, onStarted }: { open: boolean; onClose: () => void; onStarted: (id: string) => void }) {
  const [rpc, setRpc] = useState("");
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = /^https?:\/\/.+/.test(rpc) && /^0x[0-9a-fA-F]{40}$/.test(address);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ id: string }>("/api/monitor/watch", { rpc, contracts: [{ address, name }] });
      onStarted(res.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const input = "h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-[13.5px] placeholder:text-faint";
  return (
    <Drawer open={open} onClose={onClose} title="Watch a contract" width={460}>
      <p className="mb-5 text-[13px] leading-relaxed text-muted">
        The monitor only reads: blocks, receipts, traces and view calls. It never sends a transaction. Trace-based detectors need a node that serves debug_traceTransaction.
      </p>
      <label className="mb-4 block">
        <span className="label-micro mb-1.5 block">RPC endpoint</span>
        <input className={input} value={rpc} onChange={(e) => setRpc(e.target.value)} placeholder="https://…" spellCheck={false} />
      </label>
      <label className="mb-4 block">
        <span className="label-micro mb-1.5 block">Contract address</span>
        <input className={cx(input, "font-mono text-[12.5px]")} value={address} onChange={(e) => setAddress(e.target.value.trim())} placeholder="0x…" spellCheck={false} />
      </label>
      <label className="mb-6 block">
        <span className="label-micro mb-1.5 block">Name (optional)</span>
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="CommunityVault" />
      </label>
      {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
      <Button variant="primary" onClick={start} disabled={!valid || busy}>{busy ? "Connecting" : "Start watching"}</Button>
      <p className="mt-4 text-[12px] text-muted">Trusted admins, privileged functions and thresholds use the defaults. For a tuned rule set, run `breachzero monitor --config`.</p>
    </Drawer>
  );
}
