"use client";

import { useState } from "react";

// A number that changes with every answer from a form's server action. Used as the `key` of
// the form's fields: React resets a form after its action, which blanks controlled selects,
// so the fields mount afresh (with what was typed) after each answer instead.
export function useResponseKey(state: unknown): number {
  const [seen, setSeen] = useState(state);
  const [key, setKey] = useState(0);
  if (state !== seen) {
    setSeen(state);
    setKey(key + 1);
  }
  return key;
}
