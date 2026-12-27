"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronRight, FileCheck2, FileClock } from "lucide-react";
import { Initials, PortalDialog } from "@/components/portal/portal-ui";

const tabs = [
  "Overview",
  "Campers & participants",
  "Classes taken",
  "Donations",
  "Notes & flags",
  "Customer details",
];
type Member = { id: string; name: string; born: string | null; status: string; panel: ReactNode };
type ProfileProps = {
  stats: ReactNode;
  contact: ReactNode;
  enrolled: number;
  records: ReactNode[];
  first: string;
  last: string;
  family: Member[];
  openCamper?: string;
  details: ReactNode;
  donations: ReactNode;
  flags: ReactNode;
};

export function ProfilePanels({
  stats,
  contact,
  enrolled,
  records,
  first,
  last,
  family,
  openCamper,
  details,
  donations,
  flags,
}: ProfileProps) {
  const [tab, setTab] = useState(openCamper ? 1 : 0);
  const [selected, setSelected] = useState<Member | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const activeTab = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function handleAnchor() {
      const hash = location.hash;
      const editing = hash === "#edit-profile";
      if (editing || hash === "#account-flag" || hash.startsWith("#camper-")) {
        setTab(editing ? 5 : hash === "#account-flag" ? 4 : 1);
        requestAnimationFrame(() => {
          const target = editing
            ? root.current?.querySelector<HTMLDetailsElement>("#edit-profile .customer-details-edit")
            : document.getElementById(hash.slice(1));
          if (target instanceof HTMLDetailsElement) target.open = true;
          target?.scrollIntoView({ block: "start" });
          if (editing) {
            target?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus({ preventScroll: true });
            window.history.replaceState(window.history.state, "", location.pathname + location.search);
          }
        });
      }
    }
    handleAnchor();
    window.addEventListener("hashchange", handleAnchor);
    return () => window.removeEventListener("hashchange", handleAnchor);
  }, []);
  function view(index: number) {
    if (location.hash)
      window.history.replaceState(window.history.state, "", location.pathname + location.search);
    setTab(index);
    requestAnimationFrame(() => activeTab.current?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  }

  function title(label: string, index: number, count?: number) {
    return (
      <div className="ab-heading">
        <h2>{label}</h2>
        {count !== undefined && <span className="ab-count">{count}</span>}
        {tab === 0 && (
          <button
            className="ab-link"
            onClick={() => view(index)}
            type="button"
            aria-label={"View all " + label.toLowerCase()}
          >
            View all <ArrowRight size={15} />
          </button>
        )}
      </div>
    );
  }
  const list = (
    <section className="ab-panel ab-history">
      {title("Classes taken", 2, enrolled)}
      {tab === 2 && (
        <p>
          First enrolled {first} · Last enrolled {last}
        </p>
      )}
      {records.length ? (
        <>
          <div className="ab-record-head">
            <span>Program</span>
            <span>Participant</span>
            <span>Status</span>
            <span>Tuition</span>
          </div>
          {tab === 0 ? records.slice(0, 4) : records}
        </>
      ) : (
        <p className="ab-quiet">No classes or camp weeks yet.</p>
      )}
    </section>
  );
  const empty = <p>No campers or participants on this account yet.</p>;
  return (
    <div ref={root}>
      <nav aria-label="Customer sections" className="ab-profile-tabs">
        {tabs.map((label, i) => (
          <button
            type="button"
            key={label}
            ref={tab === i ? activeTab : null}
            aria-current={tab === i ? "page" : undefined}
            onClick={() => view(i)}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === 0 && (
        <div className="ab-board ab-profile-board">
          <div className="ab-stack">
            {stats}
            {list}
          </div>
          <div className="ab-stack">
            <section className="ab-panel ab-family">
              {title("Campers & participants", 1, family.length)}
              {family.length === 0
                ? empty
                : family.map((kid) => (
                    <button className="ab-kid" key={kid.id} type="button" onClick={() => setSelected(kid)}>
                      <Initials name={kid.name} />
                      <span>
                        <b>{kid.name}</b>
                        <small>{kid.born ? "Born " + kid.born : "No birth date"}</small>
                      </span>
                      <span
                        className="ab-status"
                        data-state={
                          kid.status === "Form on file"
                            ? "complete"
                            : kid.status === "No form yet"
                              ? "missing"
                              : ""
                        }
                      >
                        {kid.status === "Form on file" ? (
                          <FileCheck2 size={14} />
                        ) : kid.status === "No form yet" ? (
                          <FileClock size={14} />
                        ) : null}
                        {kid.status}
                      </span>
                      <ChevronRight size={17} />
                    </button>
                  ))}
            </section>
            <section className="ab-panel">
              {title("Customer details", 5)}
              {contact}
            </section>
          </div>
        </div>
      )}
      <div hidden={tab !== 1} className="ab-profile-section">
        {title("Campers & participants", 1, family.length)}
        {!family.length && empty}
        {family.map((kid) => (selected?.id === kid.id ? null : <div key={kid.id}>{kid.panel}</div>))}
      </div>
      {tab === 2 && list}
      <div hidden={tab !== 3} className="ab-profile-section">
        {donations}
      </div>
      <div hidden={tab !== 4} className="ab-profile-section" id="account-flag">
        {flags}
      </div>
      <div hidden={tab !== 5} className="ab-profile-section" id="edit-profile">
        {title("Customer details", 5)}
        {details}
      </div>
      {selected && (
        <PortalDialog wide title={selected.name} onClose={() => setSelected(null)}>
          {selected.panel}
        </PortalDialog>
      )}
    </div>
  );
}
