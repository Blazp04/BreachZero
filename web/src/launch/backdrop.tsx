/**
 * The public pages' background: the app's dot grid fading out downwards, with the dots turning
 * lime around the mouse pointer (see .glow-dots in index.css).
 */
import { useRef, type ReactNode } from "react";

export function PageBackdrop({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className={`relative min-h-screen bg-paper ${className ?? ""}`}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el || e.pointerType !== "mouse") return;
        const b = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - b.left}px`);
        el.style.setProperty("--my", `${e.clientY - b.top}px`);
        el.style.setProperty("--glow", "1");
      }}
      onPointerLeave={() => ref.current?.style.setProperty("--glow", "0")}
    >
      <div className="dot-grid pointer-events-none absolute inset-x-0 top-0 h-[720px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <div className="glow-dots pointer-events-none absolute inset-x-0 top-0 h-[720px] transition-opacity duration-500" aria-hidden />
      {children}
    </div>
  );
}
