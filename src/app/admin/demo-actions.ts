"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/lib/staff-access";

// Adds fake parents, campers and paid camp weeks for demos.
export async function loadDemoData() {
  const { supabase } = await requireSuperAdmin("/admin");
  const { data, error } = await supabase.rpc("load_demo_data");
  if (error) redirect(`/admin?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin", "layout");
  redirect(`/admin?message=${encodeURIComponent(`Demo data loaded: 4 families and ${data ?? 0} paid camp weeks.`)}`);
}

// Removes everything the demo loader added, and nothing else.
export async function deleteDemoData() {
  const { supabase } = await requireSuperAdmin("/admin");
  const { error } = await supabase.rpc("delete_demo_data");
  if (error) redirect(`/admin?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin", "layout");
  redirect(`/admin?message=${encodeURIComponent("Demo data deleted.")}`);
}
