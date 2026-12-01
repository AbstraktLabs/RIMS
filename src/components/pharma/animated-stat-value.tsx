"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Counts from the previous value to the new one, scoreboard-style. */
function useAnimatedCounter(target: number, durationMs = 600): number {
  const [display, setDisplay] = useState(target);
  const startRef = useRef(target);
  useEffect(() => {
    const start = startRef.current;
    const diff = target - start;
    if (diff === 0) return;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min((now - t0) / durationMs, 1);
      setDisplay(Math.round(start + diff * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
      else startRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);
  return display;
}

/** Smallest size for one-line text, and the floor before a number may break mid-digits. */
const MIN_SCALE = 0.6;
const FLOOR_SCALE = 0.4;

/**
 * Keeps a number readable inside its box without ever hiding digits. If the full value
 * is wider than the room in the parent, the text shrinks to fit (down to 60%); if that's
 * still not enough it breaks at its spaces ("Rs." on one line, the amount below) and may
 * shrink to 40%; only past that may a number break between digits. Sized for the final value, so the text doesn't
 * jump while a counter animates.
 */
export function FitText({ text, fitTo = text, className }: { text: string; fitTo?: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const oneLine = useRef<HTMLSpanElement>(null);
  const longestWord = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<{ scale: number; wrap: "no" | "words" | "any" }>({ scale: 1, wrap: "no" });

  useLayoutEffect(() => {
    const el = box.current;
    const host = el?.parentElement;
    if (!el || !host) return;
    const measure = () => {
      const full = oneLine.current?.getBoundingClientRect().width ?? 0;
      const word = longestWord.current?.getBoundingClientRect().width ?? 0;
      if (!full) return;
      // room in the parent, minus anything else on the same line (e.g. a "Dr"/"Cr" tag)
      let others = 0;
      for (const c of host.children) {
        if (c !== el && getComputedStyle(c).display.startsWith("inline")) others += c.getBoundingClientRect().width + 6;
      }
      const room = host.clientWidth - others - 1;
      const next =
        room / full >= MIN_SCALE
          ? { scale: Math.min(1, room / full), wrap: "no" as const }
          : room / word >= FLOOR_SCALE
            ? { scale: Math.min(1, room / word), wrap: "words" as const }
            : { scale: FLOOR_SCALE, wrap: "any" as const };
      setFit((p) => (p.scale === next.scale && p.wrap === next.wrap ? p : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, [fitTo]);

  const wrapClass = fit.wrap === "no" ? "whitespace-nowrap" : fit.wrap === "words" ? "leading-tight" : "leading-tight [overflow-wrap:anywhere]";
  return (
    <span ref={box} className="relative inline-block max-w-full overflow-hidden align-bottom" title={fitTo}>
      <span className={`block ${wrapClass} ${className ?? ""}`} style={fit.scale < 1 ? { fontSize: `${fit.scale}em` } : undefined}>
        {text}
      </span>
      {/* invisible copies of the final value, measured at full size */}
      <span aria-hidden className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap">
        <span ref={oneLine}>{fitTo}</span>
      </span>
      <span aria-hidden className="pointer-events-none invisible absolute left-0 top-0 w-min">
        <span ref={longestWord} className="inline-block w-min">{fitTo}</span>
      </span>
    </span>
  );
}

export function AnimatedStatValue({ value, format, className }: { value: number; format?: (n: number) => string; className?: string }) {
  const n = useAnimatedCounter(value);
  const show = (x: number) => (format ? format(x) : String(x));
  return <FitText text={show(n)} fitTo={show(value)} className={className} />;
}
