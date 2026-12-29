"use client";

import { useEffect, useRef } from "react";

// What was typed into a box before the page's scripts arrived (a slow network) is in the box but
// not in React's state: hands it over once, so the page follows what the box shows.
export function useTypedEarly<T extends HTMLInputElement | HTMLSelectElement>(shown: string, set: (value: string) => void) {
  const box = useRef<T>(null);
  const first = useRef({ shown, set });
  useEffect(() => {
    const now = box.current?.value;
    if (now !== undefined && now !== first.current.shown) first.current.set(now);
  }, []);
  return box;
}
