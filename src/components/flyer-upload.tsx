"use client";

import { useRef, useState } from "react";

/**
 * Flyer picker for the admin event form. Uploads straight to Supabase Storage
 * and keeps the public image URL in a hidden `imageUrl` field.
 */
export function FlyerUpload({
  defaultUrl,
  kind = "event",
}: {
  defaultUrl?: string | null;
  kind?: "event" | "class" | "camp";
}) {
  const isClass = kind === "class";
  const isCamp = kind === "camp";
  const assetName = isClass || isCamp ? "image" : "flyer";
  const [url, setUrl] = useState(defaultUrl ?? "");
  const [status, setStatus] = useState<"idle" | "uploading" | "error">("idle");
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setStatus("uploading");
    setMessage(`Uploading ${file.name}…`);
    try {
      const response = await fetch("/api/admin/event-flyer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: file.name, type: file.type, size: file.size }),
      });
      const result = (await response.json()) as { uploadUrl?: string; publicUrl?: string; error?: string };
      if (!response.ok || !result.uploadUrl || !result.publicUrl) throw new Error(result.error ?? "Upload failed.");
      const put = await fetch(result.uploadUrl, {
        method: "PUT",
        headers: { "content-type": file.type, "cache-control": "max-age=31536000", "x-upsert": "false" },
        body: file,
      });
      if (!put.ok) throw new Error("The image couldn't be uploaded. Please try again.");
      setUrl(result.publicUrl);
      setStatus("idle");
      setMessage(`Image uploaded. Save the ${isCamp ? "camp year" : kind} to apply it.`);
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  return (
    <fieldset className="flyer-upload">
      <legend>
        {isCamp ? "Camp page image" : isClass ? "Class image" : "Event flyer"}{" "}
        <span>{isCamp
          ? "The large image on the public camp page. A landscape image works best."
          : isClass
          ? "Used on the class detail page and in the featured carousel. A landscape image works best."
          : "Shown large on the event page and when the link is shared. Portrait or square images look best."}</span>
      </legend>
      <input name="imageUrl" type="hidden" value={url} />
      <div className="flyer-upload-body">
        <div className="flyer-upload-preview">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt={`Current ${assetName}`} src={url} />
          ) : (
            <span>No {assetName} yet</span>
          )}
        </div>
        <div className="flyer-upload-actions">
          <label className="button button-secondary">
            {status === "uploading" ? "Uploading…" : url ? `Replace ${assetName}` : `Upload ${assetName}`}
            <input
              accept="image/png,image/jpeg,image/gif,image/webp"
              disabled={status === "uploading"}
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
              ref={input}
              type="file"
            />
          </label>
          {url ? (
            <button
              className="flyer-upload-remove"
              onClick={() => {
                setUrl("");
                setStatus("idle");
                setMessage(`Image removed. Save the ${isCamp ? "camp year" : kind} to apply it.`);
              }}
              type="button"
            >
              Remove {assetName}
            </button>
          ) : null}
          <small>PNG, JPG, GIF or WebP, up to 15 MB.</small>
          {message ? (
            <p className={status === "error" ? "form-error" : "flyer-upload-note"} role="status">
              {message}
            </p>
          ) : null}
        </div>
      </div>
    </fieldset>
  );
}
