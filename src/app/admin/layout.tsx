import type { ReactNode } from "react";
import { SiteFrame } from "@/components/site-frame";
import { staffTools } from "./navigation";
import { portalData } from "./portal-data";
import { PortalShell } from "./portal-shell";
import "@fontsource-variable/dm-sans/standard.css";
import "./portal.css";
import "./workspace.css";
import "./overview.css";
import "./profile.css";

export const instant = false;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { access, user, tasks, dueCount, today, overdue, upcoming, taskError } = await portalData();
  if (!access || !user) return <SiteFrame>{children}</SiteFrame>;
  const name = user.user_metadata?.full_name;
  return (
    <PortalShell
      name={typeof name === "string" && name.trim() ? name : user.email || "Staff"}
      superAdmin={access.isSuperAdmin}
      tools={staffTools(access)}
      tasks={tasks}
      dueCount={dueCount}
      today={today}
      overdue={overdue}
      upcoming={upcoming}
      taskError={taskError}
    >
      {children}
    </PortalShell>
  );
}
