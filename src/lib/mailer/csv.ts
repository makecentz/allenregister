// A small CSV reader for contact imports (handles quotes, commas and new
// lines inside quotes, and Windows line endings).
export function parseCsv(input: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const text = input.replace(/^﻿/, "");
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else field += character;
    } else if (character === '"') quoted = true;
    else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += character;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

export type ImportedContact = {
  email: string;
  first_name: string | null;
  last_name: string | null;
  tags: string[];
};

const HEADER_ALIASES: Record<string, keyof ImportedContact> = {
  email: "email",
  "email address": "email",
  "e-mail": "email",
  first_name: "first_name",
  "first name": "first_name",
  firstname: "first_name",
  last_name: "last_name",
  "last name": "last_name",
  lastname: "last_name",
  tags: "tags",
  tag: "tags",
};

export function contactsFromCsv(input: string) {
  const [header, ...rows] = parseCsv(input);
  if (!header) return { contacts: [] as ImportedContact[], skipped: 0, error: "The file is empty." };
  const columns = header.map((name) => HEADER_ALIASES[name.trim().toLowerCase()]);
  if (!columns.includes("email"))
    return { contacts: [], skipped: 0, error: "The first row needs an “email” column." };
  const seen = new Set<string>();
  const contacts: ImportedContact[] = [];
  let skipped = 0;
  for (const cells of rows) {
    const record: ImportedContact = { email: "", first_name: null, last_name: null, tags: [] };
    columns.forEach((column, index) => {
      const value = (cells[index] ?? "").trim();
      if (!column || !value) return;
      if (column === "tags")
        record.tags = value.split(/[;|,]/).map((tag) => tag.trim()).filter(Boolean).slice(0, 20);
      else if (column === "email") record.email = value.toLowerCase();
      else record[column] = value.slice(0, 100);
    });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(record.email) || record.email.length > 320 || seen.has(record.email)) {
      skipped += 1;
      continue;
    }
    seen.add(record.email);
    contacts.push(record);
  }
  return { contacts, skipped, error: null };
}
