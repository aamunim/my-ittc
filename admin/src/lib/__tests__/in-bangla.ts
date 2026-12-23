// A browser page whose language is Bangla, for inBangla() in say.ts.
import { AsyncLocalStorage } from "node:async_hooks";
import { vi } from "vitest";

const documentElement = { dataset: { language: "bn" } as Record<string, string> };
vi.stubGlobal("window", globalThis);
vi.stubGlobal("document", { documentElement });
// Next puts this in place when it starts; its request store needs it.
vi.stubGlobal("AsyncLocalStorage", AsyncLocalStorage);
