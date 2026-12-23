"use client";

import { useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import { say } from "@/lib/say";
import { setTemplateActive } from "./actions";

export function ActiveToggle({ id, active }: { id: string; active: boolean }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string>();
  return (
    <span className="flex flex-wrap items-center gap-2">
      {active ? <Badge tone="ok">{say("Active", "চালু")}</Badge> : <Badge>{say("Off", "বন্ধ")}</Badge>}
      <button
        type="button"
        disabled={pending}
        className="text-sm text-accent underline disabled:opacity-60"
        onClick={() =>
          start(async () => {
            setMessage((await setTemplateActive(id, !active)).message);
          })
        }
      >
        {active ? say("Turn off", "বন্ধ করুন") : say("Turn on", "চালু করুন")}
      </button>
      {message ? <span className="text-[13px] text-bad">{message}</span> : null}
    </span>
  );
}
