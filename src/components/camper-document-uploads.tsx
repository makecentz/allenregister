"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useState } from "react";
import {
  CAMPER_DOCUMENT_BUCKET,
  CAMPER_DOCUMENT_KINDS,
  CAMPER_DOCUMENT_MAX_BYTES,
  CAMPER_DOCUMENT_TYPES,
  type CamperDocumentKind,
} from "@/lib/camp";

type Uploaded = { path: string; name: string };

function bucket() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  ).storage.from(CAMPER_DOCUMENT_BUCKET);
}

// File upload fields for the camp form. Each file goes straight to private
// storage in the family's own folder; the form then submits the stored path
// so the server can attach it to the camper.
export function CamperDocumentUploads({
  accountId,
  kindsOnFile,
}: {
  accountId: string;
  kindsOnFile: string[];
}) {
  const [uploaded, setUploaded] = useState<Partial<Record<CamperDocumentKind, Uploaded>>>({});
  const [busy, setBusy] = useState<CamperDocumentKind | null>(null);
  const [notice, setNotice] = useState("");
  const onFile = new Set(kindsOnFile);

  async function upload(kind: CamperDocumentKind, file: File | undefined) {
    if (!file) return;
    if (!CAMPER_DOCUMENT_TYPES.includes(file.type) || !file.size || file.size > CAMPER_DOCUMENT_MAX_BYTES) {
      setNotice("Choose a PDF or a JPG, PNG, WebP or HEIC photo up to 10 MB.");
      return;
    }
    setBusy(kind);
    setNotice("");
    const cleaned = file.name.normalize("NFKC").replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 120);
    const path = `${accountId}/${crypto.randomUUID()}--${cleaned}`;
    try {
      const { error } = await bucket().upload(path, file, { contentType: file.type });
      if (error) throw error;
      setUploaded((current) => ({ ...current, [kind]: { path, name: cleaned } }));
    } catch {
      setNotice("That file didn't upload. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="camp-documents">
      <p className="small-note">
        Upload a PDF or a clear photo of each document (up to 10 MB). Documents stay on file for
        future camp registrations.
      </p>
      {CAMPER_DOCUMENT_KINDS.map(({ kind, label, required }) => {
        const file = uploaded[kind];
        return (
          <div className="camp-document" key={kind}>
            <label>
              {label} {required ? null : <span>(optional)</span>}
              <input
                accept={CAMPER_DOCUMENT_TYPES.join(",")}
                disabled={busy !== null}
                onChange={(event) => upload(kind, event.target.files?.[0])}
                type="file"
              />
            </label>
            {file ? (
              <>
                <input name="documents" type="hidden" value={`${kind}|${file.path}`} />
                <small className="camp-document-status">Uploaded: {file.name}</small>
              </>
            ) : busy === kind ? (
              <small className="camp-document-status">Uploading…</small>
            ) : onFile.has(kind) ? (
              <small className="camp-document-status">Already on file. Upload a new one only if it changed.</small>
            ) : required ? (
              <small className="camp-document-status is-missing">Required</small>
            ) : null}
          </div>
        );
      })}
      {notice ? (
        <p className="form-error" role="alert">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
