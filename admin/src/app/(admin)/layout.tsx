import { cookies } from "next/headers";
import { pendingApprovalCount } from "@/app/(admin)/approvals/load";
import { AdminShell, type Till } from "@/components/admin-shell";
import { IdleLock } from "@/components/security/idle-lock";
import { StepUpProvider } from "@/components/security/step-up";
import { requireStaff } from "@/lib/auth";
import { tillSummary } from "@/lib/dashboard";
import { loadDailyCollections } from "@/lib/dashboard-load";
import { getInstitution } from "@/lib/institution-load";
import { DOCK_COOKIE, dockFrom, navFor } from "@/lib/nav-items";
import { ROLE_NAMES, can } from "@/lib/roles";
import { say } from "@/lib/say";

export default async function AdminLayout({ children }: LayoutProps<"/">) {
  const staff = await requireStaff();
  const [pendingApprovals, institution, days, jar] = await Promise.all([
    pendingApprovalCount(can(staff.role, "approve") ? undefined : staff.id),
    getInstitution(),
    loadDailyCollections(),
    cookies(),
  ]);
  // The till is a nicety: if it cannot be read (say the database is not updated yet), leave it out.
  let till: Till | null = null;
  if (days) {
    const s = tillSummary(days);
    till = { today: s.today, ratio: s.ratio };
  }
  const groups = navFor(staff.role);
  const dock = dockFrom(jar.get(DOCK_COOKIE)?.value, groups.flatMap((g) => g.items)).map((i) => i.href);
  return (
    <StepUpProvider>
      <IdleLock idleMinutes={staff.idleMinutes} />
      <AdminShell
        groups={groups}
        pendingApprovals={pendingApprovals}
        staffName={staff.fullName}
        roleName={ROLE_NAMES[staff.role]}
        institution={say(institution.name_en ?? institution.name_bn, institution.name_bn)}
        till={till}
        dockAtStart={dock}
      >
        {children}
      </AdminShell>
    </StepUpProvider>
  );
}
