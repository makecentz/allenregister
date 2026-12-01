import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { loadStaffAccess } from "@/lib/staff-access";

const BUCKET = "event-flyers";
const ALLOWED: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};
const MAX_BYTES = 15 * 1024 * 1024;

/**
 * Gives a signed upload URL for one flyer image. The browser uploads the file
 * straight to Supabase Storage, so large print-quality flyers don't hit the
 * server's request size limit.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const access = await loadStaffAccess(supabase, userId);
  if (!can(access, "catalog"))
    return NextResponse.json({ error: "The Classes, camp, events and instructors permission is required." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { name?: unknown; type?: unknown; size?: unknown } | null;
  const type = typeof body?.type === "string" ? body.type : "";
  const size = typeof body?.size === "number" ? body.size : 0;
  const extension = ALLOWED[type];
  if (!extension) return NextResponse.json({ error: "Flyers must be PNG, JPG, GIF or WebP images." }, { status: 400 });
  if (size <= 0 || size > MAX_BYTES) return NextResponse.json({ error: "Flyers must be under 15 MB." }, { status: 400 });
  const baseName =
    (typeof body?.name === "string" ? body.name : "")
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "flyer";
  const path = `${new Date().toISOString().slice(0, 7)}/${Date.now().toString(36)}-${baseName}.${extension}`;

  const admin = createAdminClient(userId);
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data)
    return NextResponse.json(
      { error: error?.message?.includes("not found") ? "The event-flyers storage bucket hasn't been created yet. Run the latest SQL migration in Supabase." : (error?.message ?? "Unable to start the upload.") },
      { status: 500 },
    );
  return NextResponse.json({
    uploadUrl: data.signedUrl,
    publicUrl: admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
  });
}
