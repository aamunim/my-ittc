import { say } from "@/lib/say";

// While a page loads: grey shapes where its header, numbers and list will be.
function Bar({ className }: { className: string }) {
  return <span className={`block animate-pulse rounded-lg bg-line/70 motion-reduce:animate-none ${className}`} />;
}

export default function Loading() {
  return (
    <div role="status" aria-label={say("Loading", "লোড হচ্ছে")} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Bar className="h-8 w-56" />
        <Bar className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
            <Bar className="h-3 w-20" />
            <Bar className="h-6 w-28" />
          </div>
        ))}
      </div>
      <div className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-card">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            <Bar className="size-9 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Bar className="h-3.5 w-1/3" />
              <Bar className="h-3 w-1/5" />
            </div>
            <Bar className="h-4 w-16" />
          </div>
        ))}
      </div>
      <span className="sr-only">{say("Loading…", "লোড হচ্ছে…")}</span>
    </div>
  );
}
