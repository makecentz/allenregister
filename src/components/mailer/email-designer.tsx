"use client";

import type { Editor } from "grapesjs";
import "grapesjs/dist/css/grapes.min.css";
import { useEffect, useRef, useState } from "react";
import { MERGE_TAGS } from "@/lib/mailer/constants";

type DesignOption = { id: string; name: string; mjml: string };

export function EmailDesigner({
  initialMode,
  initialMjml,
  initialHtml,
  starterTemplates,
  savedTemplates,
  savedBlocks,
  saveAction,
  saveBlockAction,
  hiddenFields,
  backHref,
}: {
  initialMode: "builder" | "html";
  initialMjml: string | null;
  initialHtml: string | null;
  starterTemplates: DesignOption[];
  savedTemplates: DesignOption[];
  savedBlocks: DesignOption[];
  saveAction: (formData: FormData) => void | Promise<void>;
  saveBlockAction: (formData: FormData) => Promise<{ ok: boolean; message: string }>;
  hiddenFields: Record<string, string>;
  backHref: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const mjmlInput = useRef<HTMLInputElement>(null);
  const htmlInput = useRef<HTMLInputElement>(null);
  const modeInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState(initialMode);
  const [rawHtml, setRawHtml] = useState(initialHtml ?? "");
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [phonePreview, setPhonePreview] = useState(false);

  useEffect(() => {
    if (mode !== "builder" || !containerRef.current || editorRef.current) return;
    let cancelled = false;
    (async () => {
      const [{ default: grapesjs }, { default: mjmlPlugin }] = await Promise.all([
        import("grapesjs"),
        import("grapesjs-mjml"),
      ]);
      if (cancelled || !containerRef.current) return;
      const editor = grapesjs.init({
        container: containerRef.current,
        height: "75vh",
        fromElement: false,
        storageManager: false,
        plugins: [mjmlPlugin],
        assetManager: {
          upload: "/api/mailer/assets",
          uploadName: "files",
          multiUpload: true,
          autoAdd: true,
        },
        components: initialMjml ?? starterTemplates[0]?.mjml ?? "",
      });
      for (const block of savedBlocks)
        editor.BlockManager.add(`saved-${block.id}`, {
          label: block.name,
          category: "Saved blocks",
          content: block.mjml,
        });
      fetch("/api/mailer/assets")
        .then((response) => (response.ok ? response.json() : { data: [] }))
        .then((body: { data: { src: string }[] }) => editor.AssetManager.add(body.data))
        .catch(() => undefined);
      editorRef.current = editor;
    })();
    return () => {
      cancelled = true;
      editorRef.current?.destroy();
      editorRef.current = null;
    };
    // The editor is created once per switch into builder mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  function compiled() {
    const editor = editorRef.current;
    if (!editor) return { mjml: initialMjml ?? "", html: initialHtml ?? "" };
    const mjml = editor.getHtml();
    const result = editor.runCommand("mjml-code-to-html") as { html?: string } | undefined;
    return { mjml, html: result?.html ?? "" };
  }

  function loadDesign(mjml: string) {
    if (!editorRef.current) return;
    if (!window.confirm("Replace the current design with this one?")) return;
    editorRef.current.setComponents(mjml);
  }

  function switchMode(next: "builder" | "html") {
    if (next === mode) return;
    if (next === "html") {
      const { html } = compiled();
      if (html) setRawHtml(html);
      setMode("html");
    } else {
      if (!window.confirm("The drag-and-drop builder cannot read hand-written HTML. Your HTML stays saved until you save a builder design. Continue?")) return;
      setMode("builder");
    }
  }

  function save() {
    if (!formRef.current || !mjmlInput.current || !htmlInput.current || !modeInput.current) return;
    if (mode === "builder") {
      const { mjml, html } = compiled();
      mjmlInput.current.value = mjml;
      htmlInput.current.value = html;
    } else {
      mjmlInput.current.value = initialMjml ?? "";
      htmlInput.current.value = rawHtml;
    }
    modeInput.current.value = mode;
    setSaving(true);
    formRef.current.requestSubmit();
  }

  async function saveSelectionAsBlock() {
    const selected = editorRef.current?.getSelected();
    if (!selected) {
      setStatus("Select a section in the design first.");
      return;
    }
    const name = window.prompt("Name this saved block");
    if (!name) return;
    const formData = new FormData();
    formData.set("name", name);
    formData.set("mjml", selected.toHTML());
    const result = await saveBlockAction(formData);
    setStatus(result.message);
    if (result.ok)
      editorRef.current?.BlockManager.add(`saved-new-${Date.now()}`, {
        label: name,
        category: "Saved blocks",
        content: selected.toHTML(),
      });
  }

  return (
    <div className="email-designer">
      <div className="email-designer-toolbar">
        <a className="admin-home" href={backHref}>
          ← Back
        </a>
        <div className="email-designer-modes" role="group" aria-label="Editor">
          <button aria-pressed={mode === "builder"} onClick={() => switchMode("builder")} type="button">
            Drag and drop
          </button>
          <button aria-pressed={mode === "html"} onClick={() => switchMode("html")} type="button">
            HTML
          </button>
        </div>
        {mode === "builder" ? (
          <>
            <select
              aria-label="Start from a design"
              defaultValue=""
              onChange={(event) => {
                const option = [...starterTemplates, ...savedTemplates].find((item) => item.id === event.target.value);
                if (option) loadDesign(option.mjml);
                event.target.value = "";
              }}
            >
              <option value="">Start from a design…</option>
              <optgroup label="Allens Lane designs">
                {starterTemplates.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </optgroup>
              {savedTemplates.length ? (
                <optgroup label="Saved templates">
                  {savedTemplates.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            <button className="button" onClick={saveSelectionAsBlock} type="button">
              Save selection as block
            </button>
          </>
        ) : null}
        <details className="email-merge-tags">
          <summary>Merge tags</summary>
          <ul>
            {MERGE_TAGS.map((item) => (
              <li key={item.tag}>
                <button onClick={() => navigator.clipboard?.writeText(item.tag).then(() => setStatus(`Copied ${item.tag}`))} type="button">
                  <code>{item.tag}</code> {item.label}
                </button>
              </li>
            ))}
          </ul>
        </details>
        <button className="button button-primary" disabled={saving} onClick={save} type="button">
          {saving ? "Saving…" : "Save design"}
        </button>
      </div>
      {status ? <p className="admin-message" role="status">{status}</p> : null}
      {mode === "builder" ? (
        <div className="email-designer-canvas" ref={containerRef} />
      ) : (
        <div className="email-html-editor">
          <label>
            HTML
            <textarea onChange={(event) => setRawHtml(event.target.value)} spellCheck={false} value={rawHtml} />
          </label>
          <div className="email-html-preview">
            <div className="email-designer-modes" role="group" aria-label="Preview size">
              <button aria-pressed={!phonePreview} onClick={() => setPhonePreview(false)} type="button">
                Desktop
              </button>
              <button aria-pressed={phonePreview} onClick={() => setPhonePreview(true)} type="button">
                Phone
              </button>
            </div>
            <iframe data-phone={phonePreview} sandbox="" srcDoc={rawHtml} title="Email preview" />
          </div>
        </div>
      )}
      <form action={saveAction} ref={formRef}>
        {Object.entries(hiddenFields).map(([name, value]) => (
          <input key={name} name={name} type="hidden" value={value} />
        ))}
        <input name="mjml" ref={mjmlInput} type="hidden" />
        <input name="html" ref={htmlInput} type="hidden" />
        <input name="editor" ref={modeInput} type="hidden" />
      </form>
    </div>
  );
}
