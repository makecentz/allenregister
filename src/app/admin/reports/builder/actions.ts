"use server";

import { revalidatePath } from "next/cache";
import { cleanSpec, specForRun, type ReportResult, type ReportSpec } from "@/lib/report-builder";
import { requireStaffPermission } from "@/lib/staff-access";

const PAGE = "/admin/reports/builder";
const MISSING_MIGRATION =
  "Run the latest database update (20261217090000_custom_report_builder.sql) in Supabase to use the report builder.";

function friendly(message: string) {
  return /run_custom_report|saved_reports|schema cache|does not exist/i.test(message) ? MISSING_MIGRATION : message;
}

export async function runReport(spec: ReportSpec): Promise<{ result?: ReportResult; error?: string }> {
  const { supabase } = await requireStaffPermission("report_builder", PAGE);
  const clean = specForRun(cleanSpec(spec));
  if (!clean.table) return { error: "Choose a table to report on." };
  if (!clean.columns.length) return { error: "Add at least one column." };
  const { data, error } = await supabase.rpc("run_custom_report", { p_spec: clean });
  if (error) return { error: friendly(error.message) };
  return { result: data as ReportResult };
}

export async function saveReport(input: {
  id?: string | null;
  name: string;
  description?: string;
  spec: ReportSpec;
}): Promise<{ id?: string; error?: string }> {
  const { supabase } = await requireStaffPermission("report_builder", PAGE);
  const name = input.name.trim().slice(0, 120);
  if (!name) return { error: "Give the report a name first." };
  const spec = cleanSpec(input.spec);
  if (!spec.table || !spec.columns.length) return { error: "Choose a table and at least one column before saving." };
  const row = { name, description: input.description?.trim() || null, spec, updated_at: new Date().toISOString() };
  const query = input.id
    ? supabase.from("saved_reports").update(row).eq("id", input.id).select("id").single()
    : supabase.from("saved_reports").insert(row).select("id").single();
  const { data, error } = await query;
  if (error) return { error: friendly(error.message) };
  revalidatePath(PAGE);
  return { id: data.id as string };
}

export async function deleteReport(id: string): Promise<{ error?: string }> {
  const { supabase } = await requireStaffPermission("report_builder", PAGE);
  const { error } = await supabase.from("saved_reports").delete().eq("id", id);
  if (error) return { error: friendly(error.message) };
  revalidatePath(PAGE);
  return {};
}
