import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminProductForm } from "@/components/admin-product-form";
import { updateProduct } from "@/app/admin/actions";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
export const instant = false;
export default async function EditProductPage({ params, searchParams }: { params: Promise<{ itemId: string }>; searchParams: Promise<{ error?: string }> }) { const { itemId } = await params; const { error } = await searchParams; const supabase = await createClient(); const { data: claimsData } = await supabase.auth.getClaims(); const user = claimsData?.claims; if (!user) redirect(`/login?next=/admin/products/${itemId}`); await requirePagePermission(supabase, user.sub, "products"); const { data: item } = await supabase.from("catalog_items").select("id,title,status,short_description,description,audience,price_cents,inventory_quantity,low_stock_threshold,image_path,metadata").eq("id", itemId).eq("item_type", "product").maybeSingle(); if (!item) notFound(); return <main className="admin-page"><header className="admin-header"><div><p className="eyebrow">Allens Lane staff portal</p><h1>Edit product</h1></div><Link className="admin-home" href="/admin/products">← Shop products</Link></header>{error ? <p className="form-error">{error}</p> : null}<AdminProductForm action={updateProduct} item={item} /></main>; }
