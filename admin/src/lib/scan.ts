// What a 2D scanner typed, and how to tell a scanner from a person.
//
// A USB scanner is a keyboard: it types the code very fast and then presses Enter. When the
// computer's keyboard is set to Bangla (Avro, Bijoy) the characters come out in Bangla; the
// panel then reads the physical keys (KeyboardEvent.code) instead, so the code is English again.

export type ScanTarget =
  | { kind: "receipt"; token: string; foreign: string | null }
  | { kind: "card"; token: string; foreign: string | null }
  | { kind: "exam"; token: string; foreign: string | null }
  | { kind: "student"; code: string }
  | { kind: "link"; host: string }
  | { kind: "unknown"; text: string };

const RECEIPT_TOKEN = /^[0-9a-f]{32}$/;
const CARD_TOKEN = /^[0-9a-f]{24}$/;
const STUDENT_CODE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/;

/** The path an ID card's QR opens, under the panel's public address. */
export function cardPath(token: string): string {
  return `/c/${token}`;
}

/**
 * What a scanned text is. ourHosts: the panel's own hosts (lowercase, with port); a receipt or
 * card link from any other host is someone else's (foreign holds that host).
 */
export function parseScan(raw: string, ourHosts: readonly string[]): ScanTarget {
  // Scanners can add control characters.
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (/^https?:\/\//i.test(text)) {
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return { kind: "unknown", text };
    }
    const host = url.host.toLowerCase();
    const foreign = ourHosts.includes(host) ? null : host;
    const path = url.pathname.replace(/\/+$/, "");
    const receipt = /^\/verify\/([0-9a-f]{32})$/.exec(path);
    if (receipt) return { kind: "receipt", token: receipt[1], foreign };
    const card = /^\/c\/([0-9a-f]{24})$/.exec(path);
    if (card) return { kind: "card", token: card[1], foreign };
    const exam = /^\/e\/([0-9a-f]{24})$/.exec(path);
    if (exam) return { kind: "exam", token: exam[1], foreign };
    return { kind: "link", host };
  }
  if (RECEIPT_TOKEN.test(text)) return { kind: "receipt", token: text, foreign: null };
  if (CARD_TOKEN.test(text)) return { kind: "card", token: text, foreign: null };
  if (STUDENT_CODE.test(text)) return { kind: "student", code: text };
  return { kind: "unknown", text };
}

const DIGIT_SHIFT = ")!@#$%^&*(";
const PUNCT: Record<string, [string, string]> = {
  Minus: ["-", "_"],
  Equal: ["=", "+"],
  BracketLeft: ["[", "{"],
  BracketRight: ["]", "}"],
  Backslash: ["\\", "|"],
  Semicolon: [";", ":"],
  Quote: ["'", '"'],
  Backquote: ["`", "~"],
  Comma: [",", "<"],
  Period: [".", ">"],
  Slash: ["/", "?"],
  Space: [" ", " "],
  NumpadDivide: ["/", "/"],
  NumpadMultiply: ["*", "*"],
  NumpadSubtract: ["-", "-"],
  NumpadAdd: ["+", "+"],
  NumpadDecimal: [".", "."],
};

/**
 * The character a key types on a US keyboard, whatever layout the computer is set to. null for
 * keys that type nothing (Shift, arrows, F-keys).
 */
export function usKey(code: string, shift: boolean, caps = false): string | null {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return shift !== caps ? letter[1] : letter[1].toLowerCase();
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
  if (digit) return code.startsWith("Digit") && shift ? DIGIT_SHIFT[Number(digit[1])] : digit[1];
  const p = PUNCT[code];
  return p ? p[shift ? 1 : 0] : null;
}

/** Bangla digits typed by hand into a box, as English ones (for the scan box on the test page). */
export function asciiScan(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
}

/** Gaps longer than this between keys mean a person is typing. */
export const SCAN_GAP_MS = 60;
/** Fewer characters than this are not taken as a scan. */
export const SCAN_MIN_LENGTH = 4;

/**
 * Collects fast keys; finish() at Enter or Tab returns the scanned text, or null if the keys
 * came at a person's pace. A slow key starts a new run, so a person typing then a scan still
 * reads the scan alone.
 */
export class ScanDetector {
  private chars: string[] = [];
  private last = -Infinity;
  private first = 0;

  push(char: string, at: number): void {
    if (at - this.last > SCAN_GAP_MS) {
      this.chars = [];
      this.first = at;
    }
    this.chars.push(char);
    this.last = at;
  }

  /** Characters so far in the current fast run. */
  get length(): number {
    return this.chars.length;
  }

  /** True while the last key was recent enough that more of a scan may come. */
  active(at: number): boolean {
    return this.chars.length > 0 && at - this.last <= SCAN_GAP_MS;
  }

  finish(at: number): string | null {
    const ok =
      this.chars.length >= SCAN_MIN_LENGTH &&
      at - this.last <= SCAN_GAP_MS * 2 &&
      // On average well under a person's pace.
      (this.last - this.first) / Math.max(1, this.chars.length - 1) <= SCAN_GAP_MS / 2;
    const text = ok ? this.chars.join("") : null;
    this.reset();
    return text;
  }

  reset(): void {
    this.chars = [];
    this.last = -Infinity;
  }
}

/** Escape % and _ for a PostgREST ilike that must match the text exactly (case aside). */
export function exactLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
