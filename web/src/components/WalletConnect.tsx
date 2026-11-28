import { AnimatePresence, motion } from "motion/react";
import { Check, LoaderCircle, LogOut, Wallet, X, Zap } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { addressHue, connect, disconnect, hasBrowserWallet, shortAddress, useWallet, type WalletKind } from "../lib/wallet";
import { cx } from "./ui";

/** A small round avatar coloured from the address. */
export function AddressDot({ address, size = 18 }: { address: string; size?: number }) {
  const h = addressHue(address);
  return (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, background: `conic-gradient(from ${h}deg, hsl(${h} 85% 60%), hsl(${(h + 120) % 360} 80% 45%), hsl(${(h + 240) % 360} 85% 60%), hsl(${h} 85% 60%))` }}
    />
  );
}

/** The two ways to connect, as large option cards. Used by the wizard and the connect dialog. */
export function WalletOptions({ dark, onConnected }: { dark?: boolean; onConnected?: (address: string) => void }) {
  const w = useWallet();
  const [pending, setPending] = useState<WalletKind | null>(null);
  const browser = hasBrowserWallet();

  async function go(kind: WalletKind) {
    setPending(kind);
    const a = await connect(kind);
    setPending(null);
    if (a) onConnected?.(a);
  }

  const options: { kind: WalletKind; title: string; sub: string; icon: ReactNode; disabled?: boolean }[] = [
    {
      kind: "injected",
      title: "Browser wallet",
      sub: browser ? "MetaMask, Rabby, Coinbase Wallet…" : "None detected in this browser",
      icon: <Wallet size={20} strokeWidth={1.75} />,
      disabled: !browser,
    },
    { kind: "demo", title: "Demo wallet", sub: "A throwaway address, for trying the flow", icon: <Zap size={20} strokeWidth={1.75} /> },
  ];

  return (
    <div className="flex flex-col gap-2.5">
      {options.map((o) => (
        <button
          key={o.kind}
          disabled={o.disabled || w.connecting}
          onClick={() => go(o.kind)}
          className={cx(
            "group flex items-center gap-4 rounded-2xl border p-4 text-left transition-all disabled:opacity-45",
            dark ? "border-white/12 bg-white/[0.04] hover:border-brand hover:bg-white/[0.07]" : "border-line-strong bg-surface hover:border-ink hover:shadow-lift",
          )}
        >
          <span className={cx("flex size-11 items-center justify-center rounded-xl transition-colors", dark ? "bg-white/10 text-white group-hover:bg-brand group-hover:text-on-brand" : "bg-sunken group-hover:bg-brand")}>
            {pending === o.kind ? <LoaderCircle size={20} className="animate-spin" /> : o.icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14.5px] font-semibold">{o.title}</span>
            <span className={cx("block text-[12.5px]", dark ? "text-white/55" : "text-muted")}>{pending === o.kind ? "Waiting for the wallet…" : o.sub}</span>
          </span>
        </button>
      ))}
      {w.error && <div className={cx("rounded-xl px-3.5 py-2.5 text-[12.5px]", dark ? "bg-signal/15 text-[#ff9c9e]" : "bg-bad-soft text-bad")}>{w.error}</div>}
    </div>
  );
}

/** The connect dialog. */
export function ConnectDialog({ open, onClose, title = "Connect a wallet", children }: { open: boolean; onClose: () => void; title?: string; children?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog" aria-modal="true"
            className="relative w-full max-w-[400px] rounded-[24px] border border-white/10 bg-[#141516] p-6 text-white shadow-pop"
            initial={{ y: 24, scale: 0.96, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 16, scale: 0.97, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
          >
            <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
              <X size={17} />
            </button>
            <h2 className="mb-1 text-[20px] font-bold tracking-[-0.02em]">{title}</h2>
            {children && <p className="mb-5 text-[13px] text-white/55">{children}</p>}
            <WalletOptions dark onConnected={onClose} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The wallet button for a page header: connect, or the connected address with a disconnect menu. */
export function WalletButton({ dark, onConnect }: { dark?: boolean; onConnect: () => void }) {
  const w = useWallet();
  const [menu, setMenu] = useState(false);
  if (!w.address)
    return (
      <button onClick={onConnect} className="inline-flex h-9 items-center gap-2 rounded-full bg-brand px-4 text-[13px] font-semibold text-on-brand transition-colors hover:bg-brand-strong">
        <Wallet size={15} /> Connect wallet
      </button>
    );
  return (
    <div className="relative">
      <button
        onClick={() => setMenu((m) => !m)}
        className={cx("inline-flex h-9 items-center gap-2 rounded-full border pr-3.5 pl-1.5 font-mono text-[12.5px]", dark ? "border-white/15 bg-white/5 text-white hover:border-white/40" : "border-line-strong bg-surface hover:border-ink")}
      >
        <AddressDot address={w.address} size={24} />
        {shortAddress(w.address)}
        {w.kind === "demo" && <span className="rounded bg-brand/90 px-1 text-[9.5px] font-bold text-on-brand">DEMO</span>}
      </button>
      <AnimatePresence>
        {menu && (
          <motion.div
            initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            className={cx("absolute right-0 z-30 mt-2 w-48 rounded-xl border p-1 shadow-pop", dark ? "border-white/10 bg-[#1a1b1d] text-white" : "border-line bg-surface")}
          >
            <div className={cx("flex items-center gap-2 px-3 py-2 text-[12px]", dark ? "text-white/60" : "text-muted")}>
              <Check size={13} className="text-brand" /> Connected
            </div>
            <button
              onClick={() => {
                disconnect();
                setMenu(false);
              }}
              className={cx("flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px]", dark ? "hover:bg-white/10" : "hover:bg-ink/5")}
            >
              <LogOut size={14} /> Disconnect
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
