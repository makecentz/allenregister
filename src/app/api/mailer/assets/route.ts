import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { loadStaffAccess } from "@/lib/staff-access";

const ALLOWED = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

async function staffOnly() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return null;
  const access = await loadStaffAccess(supabase, claims.claims.sub);
  return can(access, "mailer") ? claims.claims.sub : null;
}

// Image library for the email builder. Images are public so they display in
// every inbox.
export async function GET() {
  if (!(await staffOnly())) return new NextResponse("Unauthorized", { status: 401 });
  const admin = createAdminClient();
  const { data } = await admin.storage
    .from("mailer-images")
    .list("", { limit: 200, sortBy: { column: "created_at", order: "desc" } });
  return NextResponse.json({
    data: (data ?? [])
      .filter((file) => file.name && !file.name.startsWith("."))
      .map((file) => ({ src: admin.storage.from("mailer-images").getPublicUrl(file.name).data.publicUrl, name: file.name })),
  });
}

export async function POST(request: Request) {
  if (!(await staffOnly())) return new NextResponse("Unauthorized", { status: 401 });
  const form = await request.formData();
  const files = form.getAll("files").filter((item): item is File => item instanceof File);
  if (!files.length) return NextResponse.json({ error: "Choose an image." }, { status: 400 });
  const admin = createAdminClient();
  const uploaded: { src: string; name: string }[] = [];
  for (const file of files.slice(0, 10)) {
    if (!ALLOWED.has(file.type) || file.size > MAX_BYTES)
      return NextResponse.json({ error: "Images must be PNG, JPG, GIF or WebP and under 5 MB." }, { status: 400 });
    const extension = file.type.split("/")[1].replace("jpeg", "jpg");
    const safeName = file.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "image";
    const path = `${Date.now()}-${safeName}.${extension}`;
    const { error } = await admin.storage
      .from("mailer-images")
      .upload(path, await file.arrayBuffer(), { contentType: file.type, cacheControl: "31536000" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    uploaded.push({ src: admin.storage.from("mailer-images").getPublicUrl(path).data.publicUrl, name: path });
  }
  return NextResponse.json({ data: uploaded });
}
