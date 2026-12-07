"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useState, type FormEvent } from "react";

const BUCKET = "staff-task-attachments";
const MAX_BYTES = 10 * 1024 * 1024;
const types = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];

function storage() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  ).storage.from(BUCKET);
}

function displayName(name: string) {
  return name.slice(name.indexOf("--") + 2);
}

export function TaskAttachments({ taskId, canUpload }: { taskId: string; canUpload: boolean }) {
  const [files, setFiles] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    try {
      const all: string[] = [];
      const bucket = storage();
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await bucket.list(taskId, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
        if (error) throw error;
        all.push(...data.filter((item) => item.id).map((item) => item.name));
        if (data.length < 100) break;
      }
      setFiles(all);
    } catch {
      setNotice("Attachments couldn’t load. Close and reopen this section to try again.");
    } finally {
      setLoading(false);
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canUpload) return;
    const form = event.currentTarget;
    const selected = new FormData(form).getAll("attachments").filter((file): file is File => file instanceof File && Boolean(file.name));
    if (!selected.length) return;
    if (selected.some((file) => !types.includes(file.type) || !file.size || file.size > MAX_BYTES)) {
      setNotice("Choose PDFs or JPG, PNG, WebP or GIF images up to 10 MB each.");
      return;
    }
    setBusy(true);
    setNotice("Uploading…");
    let added = 0;
    try {
      const bucket = storage();
      for (const file of selected) {
        const cleaned = file.name.normalize("NFKC").replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 125);
        const { error } = await bucket.upload(`${taskId}/${crypto.randomUUID()}--${cleaned}`, file, { contentType: file.type });
        if (!error) added += 1;
      }
    } catch {
      // Keep successfully uploaded files and let staff retry the rest.
    } finally {
      form.reset();
      setBusy(false);
      setNotice(added === selected.length
        ? `${added} ${added === 1 ? "file" : "files"} attached.`
        : `${added} of ${selected.length} files attached. Select any missing files to retry.`);
      await load();
    }
  }

  async function download(name: string) {
    try {
      const { data, error } = await storage().download(`${taskId}/${name}`);
      if (error) throw error;
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = displayName(name);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setNotice("This file couldn’t be downloaded. Try again.");
    }
  }

  return (
    <details className="staff-task-attachments" onToggle={(event) => {
      if (event.currentTarget.open && !files && !loading) void load();
    }}>
      <summary>Attachments{files?.length ? ` (${files.length})` : ""}</summary>
      {loading && <p role="status">Loading attachments…</p>}
      {files?.length === 0 && !loading && <p>No attachments yet.</p>}
      {files && files.length > 0 && (
        <ul>{files.map((name) => (
          <li key={name}>
            <button className="task-attachment-download" type="button" onClick={() => void download(name)}>
              {displayName(name)}
            </button>
          </li>
        ))}</ul>
      )}
      {canUpload && (
        <form onSubmit={(event) => void upload(event)}>
          <label>
            Add PDFs or images <span>(up to 10 MB each)</span>
            <input type="file" name="attachments" accept={types.join(",")} multiple required disabled={busy} />
          </label>
          <button className="button" type="submit" disabled={busy}>Upload attachments</button>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
    </details>
  );
}
