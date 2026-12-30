"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Search, X } from "lucide-react";
import { Initials } from "@/components/portal/portal-ui";
import { searchAdminAccounts, type AccountMatch } from "./actions";
import "./admin-email-picker.css";

type Results = { term: string; rows: AccountMatch[]; failed?: boolean };

export function AdminEmailPicker() {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [selected, setSelected] = useState<AccountMatch | null>(null);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const [results, setResults] = useState<Results>();
  const term = value.trim().toLowerCase();
  const open = focused && !selected && term.length >= 2;
  const current = results?.term === term ? results : undefined;
  const rows = current?.rows ?? [];

  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const matches = await searchAdminAccounts(term);
        if (live) setResults({ term, rows: matches });
      } catch {
        if (live) setResults({ term, rows: [], failed: true });
      }
    }, 240);
    return () => {
      clearTimeout(timer);
      live = false;
    };
  }, [open, term]);

  useEffect(() => {
    if (active >= 0) document.getElementById(id + "-" + active)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);

  function close() {
    setFocused(false);
    setActive(-1);
  }

  function choose(account: AccountMatch) {
    setValue(account.email);
    setSelected(account);
    setResults(undefined);
    close();
    field.current?.focus();
  }

  function change(next: string) {
    setValue(next);
    setSelected(null);
    setActive(-1);
    setResults(undefined);
    setFocused(true);
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (selected || term.length < 2) return;
      event.preventDefault();
      setFocused(true);
      if (rows.length)
        setActive(
          event.key === "ArrowDown" ? (active + 1) % rows.length : active <= 0 ? rows.length - 1 : active - 1,
        );
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (rows[active]) choose(rows[active]);
    }
  }

  return (
    <div className="staff-search-picker">
      <label htmlFor={id}>Email of an existing Allens Lane account</label>
      <div className="staff-search-control">
        <Search size={18} aria-hidden="true" />
        <input
          ref={field}
          id={id}
          type="email"
          role="combobox"
          name="email"
          required
          placeholder="Start typing a name or email"
          value={value}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={id + "-list"}
          aria-activedescendant={open && rows[active] ? id + "-" + active : undefined}
          aria-describedby={id + "-hint"}
          onChange={(event) => change(event.target.value)}
          onFocus={() => setFocused(true)}
          onClick={() => setFocused(true)}
          onBlur={close}
          onKeyDown={navigate}
        />
        {value && (
          <button
            type="button"
            aria-label="Clear account"
            className="staff-search-clear"
            onClick={() => {
              change("");
              field.current?.focus();
            }}
          >
            <X size={17} />
          </button>
        )}
        <div className="staff-search-menu" hidden={!open}>
          <ul id={id + "-list"} role="listbox" aria-label="Matching accounts">
            {rows.map((row, index) => (
              <li
                key={row.id}
                id={id + "-" + index}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(row)}
              >
                <Initials name={row.name || row.email} />
                <span>
                  {row.name && <strong>{row.name}</strong>}
                  <span>{row.email}</span>
                </span>
              </li>
            ))}
          </ul>
          {open && !rows.length && (
            <p>
              {!current
                ? "Searching accounts…"
                : current.failed
                  ? "Search is unavailable. You can still enter the full email address."
                  : "No matching accounts to add. Check the spelling or the current staff list."}
            </p>
          )}
        </div>
      </div>
      <input name="selectedAccountId" type="hidden" value={selected?.id ?? ""} />
      <div id={id + "-hint"} className="staff-search-hint" role="status">
        {selected ? (
          <>
            <Check size={16} /> {selected.name || selected.email} selected
          </>
        ) : open && rows.length ? (
          rows.length +
          (rows.length === 1 ? " match." : " matches.") +
          " Use the arrow keys and Enter to choose."
        ) : open ? (
          current ? (
            current.failed ? (
              "Search unavailable."
            ) : (
              "No matching accounts."
            )
          ) : (
            "Searching…"
          )
        ) : (
          "Enter at least two characters or type the full address."
        )}
      </div>
    </div>
  );
}
