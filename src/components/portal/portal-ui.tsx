"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Initials({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const letters = [words[0], words.length > 1 ? words.at(-1) : ""]
    .map((word) => word?.[0])
    .join("")
    .toUpperCase();
  return (
    <span aria-hidden="true" className={`ab-avatar tint-${(name.charCodeAt(0) || 0) % 4}`}>
      {letters || "•"}
    </span>
  );
}

export function PortalDialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`ab-dialog${wide ? " wide" : ""}`}
      aria-labelledby={heading}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div>
        <div className="ab-heading">
          <h2 id={heading}>{title}</h2>
          <button className="ab-icon" type="button" aria-label="Close" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function StatNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current!;
    if (!value || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const started = performance.now();
    let frame = 0;
    function draw(now: number) {
      const fraction = Math.min(1, Math.max(0, (now - started) / 720));
      node.textContent = Math.round(value * (1 - (1 - fraction) ** 3)).toLocaleString("en-US");
      if (fraction < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={ref}>{value.toLocaleString("en-US")}</span>;
}
