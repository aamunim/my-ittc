"use client";

import { useActionState, useRef } from "react";
import { addNote, NOTE_CHIPS } from "@/lib/approval-inbox";
import { SubmitButton } from "@/components/submit-button";
import { btn, inputClass } from "@/components/ui";
import { useResponseKey } from "@/lib/use-response-key";
import type { DecisionState } from "./actions";

const okBtn =
  "inline-flex h-10 items-center justify-center rounded-lg bg-ok px-4 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60";
const badBtn =
  "inline-flex h-10 items-center justify-center rounded-lg border border-bad/40 bg-card px-4 text-[15px] text-bad hover:bg-bad-soft disabled:opacity-60";

function Result({ state }: { state: DecisionState }) {
  if (state?.message)
    return (
      <p role="alert" className="text-[13px] text-bad">
        {state.message}
      </p>
    );
  if (state?.done)
    return (
      <p role="status" className="text-[13px] text-ok">
        {state.done}
      </p>
    );
  return null;
}

// Approve or reject, with a note (required to reject). In the inbox it has quick notes and the
// ids the A and R keys look for.
export function DecideForm({
  action,
  inbox = false,
}: {
  action: (prev: DecisionState, formData: FormData) => Promise<DecisionState>;
  inbox?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const note = useRef<HTMLInputElement>(null);
  // Remount after each answer so the note typed before an error comes back (React resets forms).
  const key = useResponseKey(state);
  if (state?.done) return <Result state={state} />;
  return (
    <form key={key} action={formAction} className="flex flex-col gap-2">
      {inbox ? (
        <div className="flex flex-wrap gap-1.5">
          {NOTE_CHIPS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                if (!note.current) return;
                note.current.value = addNote(note.current.value, c);
                note.current.focus();
              }}
              className="rounded-full border border-dashed border-field px-2.5 py-0.5 text-[12.5px] text-muted hover:bg-page"
            >
              + {c}
            </button>
          ))}
        </div>
      ) : null}
      <input
        ref={note}
        id={inbox ? "decide-note" : undefined}
        name="note"
        defaultValue={state?.values?.note ?? ""}
        maxLength={300}
        placeholder="নোট (নাকচ করলে বাধ্যতামূলক)"
        aria-label="সিদ্ধান্তের নোট"
        className={`${inputClass} h-10`}
      />
      <div className="flex flex-wrap gap-2">
        <button
          id={inbox ? "decide-approve" : undefined}
          type="submit"
          name="decision"
          value="approve"
          disabled={pending}
          className={okBtn}
        >
          অনুমোদন
          {inbox ? <kbd className="ml-2 hidden rounded border border-white/40 px-1 lg:inline font-mono text-[11px]">A</kbd> : null}
        </button>
        <button id={inbox ? "decide-reject" : undefined} type="submit" name="decision" value="reject" disabled={pending} className={badBtn}>
          নাকচ
          {inbox ? <kbd className="ml-2 hidden rounded border border-bad/40 px-1 lg:inline font-mono text-[11px]">R</kbd> : null}
        </button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function WithdrawButton({ action }: { action: (prev: DecisionState) => Promise<DecisionState> }) {
  const [state, formAction] = useActionState(action, undefined);
  if (state?.done) return <Result state={state} />;
  return (
    <form
      action={formAction}
      onSubmit={(ev) => !window.confirm("অনুরোধটি তুলে নেবেন?") && ev.preventDefault()}
      className="flex flex-col items-end gap-1"
    >
      <SubmitButton className={`${btn.secondary} h-10! px-4! text-bad!`}>তুলে নিন</SubmitButton>
      <Result state={state} />
    </form>
  );
}
