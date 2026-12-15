import { signOut } from "@/app/login/actions";
import { pendingApprovalCount } from "@/app/(admin)/approvals/load";
import { Nav } from "@/components/nav";
import { requireStaff } from "@/lib/auth";
import { ROLE_NAMES } from "@/lib/roles";

export default async function AdminLayout({ children }: LayoutProps<"/">) {
  const staff = await requireStaff();
  const pendingApprovals = await pendingApprovalCount();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <nav aria-label="অ্যাডমিন মেনু" className="flex print:hidden flex-col gap-3 bg-nav px-3 py-4 text-nav-ink md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:py-5">
        <div className="px-3 text-lg font-bold text-white">
          MY ITTC <span className="text-xs font-medium text-nav-muted">অ্যাডমিন</span>
        </div>
        <Nav role={staff.role} pendingApprovals={pendingApprovals} />
        <div className="mt-auto hidden border-t border-nav-active px-3 pt-3 text-sm md:block">
          <div className="truncate text-white">{staff.fullName}</div>
          <div className="text-nav-muted">{ROLE_NAMES[staff.role]}</div>
          <form action={signOut} className="mt-2">
            <button type="submit" className="text-nav-muted underline-offset-2 hover:text-white hover:underline">
              লগআউট
            </button>
          </form>
        </div>
      </nav>
      <main className="mx-auto flex w-full min-w-0 max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-8 sm:py-7 print:p-0">
        {children}
        <form action={signOut} className="border-t border-line pt-3 text-sm text-muted md:hidden print:hidden">
          {staff.fullName} · {ROLE_NAMES[staff.role]} ·{" "}
          <button type="submit" className="underline">
            লগআউট
          </button>
        </form>
      </main>
    </div>
  );
}
