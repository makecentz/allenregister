import type { ReactNode } from "react";
import { SiteFrame } from "@/components/site-frame";
import { staffTools } from "./navigation";
import { portalData } from "./portal-data";
import { PortalShell } from "./portal-shell";
import { readPins } from "./sidebar-pins";
import "@fontsource-variable/dm-sans/standard.css";
import "@/components/portal/portal.css";
import "./workspace.css";
import "@/components/portal/overview.css";
import "./profile.css";
import "./camp-overview.css";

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
      savedPins={readPins(user.user_metadata?.sidebar_pins)}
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
