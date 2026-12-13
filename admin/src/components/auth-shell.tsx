import type { ReactNode } from "react";

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-card p-6 sm:p-8">
        <div className="mb-6">
          <div className="text-lg font-bold">
            MY ITTC <span className="text-xs font-medium text-muted">অ্যাডমিন</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold">{title}</h1>
        </div>
        {children}
      </div>
    </main>
  );
}
