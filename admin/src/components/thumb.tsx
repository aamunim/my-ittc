import type { ReactNode } from "react";

// A small, non-interactive picture of a design, for picking among ready-made ones.
export function Thumb({ width, scale, height = 210, children }: { width: number; scale: number; height?: number; children: ReactNode }) {
  return (
    <span aria-hidden className="pointer-events-none relative block overflow-hidden rounded-lg bg-page" style={{ height }}>
      <span className="absolute top-3 left-1/2 block origin-top" style={{ width, transform: `translateX(-50%) scale(${scale})` }}>
        {children}
      </span>
    </span>
  );
}
