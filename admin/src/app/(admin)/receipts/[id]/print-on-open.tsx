"use client";

import { useEffect } from "react";

// "Print again" from a scanned receipt: open the print dialog once the page has laid out, then
// take ?print off the address so going back or reloading does not print again.
export function PrintOnOpen() {
  useEffect(() => {
    const t = window.setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete("print");
      window.history.replaceState(window.history.state, "", url);
      window.print();
    }, 400);
    return () => window.clearTimeout(t);
  }, []);
  return null;
}
