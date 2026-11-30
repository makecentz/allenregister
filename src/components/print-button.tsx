"use client";

export function PrintButton({ label = "Print tickets" }: { label?: string }) {
  return (
    <button className="button" onClick={() => window.print()} type="button">
      {label}
    </button>
  );
}
