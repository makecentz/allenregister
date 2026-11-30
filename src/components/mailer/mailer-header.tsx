import Link from "next/link";

const SECTIONS = [
  { href: "/admin/mailer", label: "Overview" },
  { href: "/admin/mailer/campaigns", label: "Campaigns" },
  { href: "/admin/mailer/contacts", label: "Contacts" },
  { href: "/admin/mailer/segments", label: "Segments" },
  { href: "/admin/mailer/automations", label: "Automations" },
  { href: "/admin/mailer/templates", label: "Templates" },
  { href: "/admin/mailer/settings", label: "Settings" },
];

export function MailerHeader({
  title,
  current,
  message,
  error,
  children,
}: {
  title: string;
  current: string;
  message?: string;
  error?: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane Mailer</p>
          <h1>{title}</h1>
        </div>
        <div>
          {children}
          <Link className="admin-home" href="/admin">
            Staff portal
          </Link>
        </div>
      </header>
      <nav aria-label="Mailer" className="mailer-nav">
        {SECTIONS.map((section) => (
          <Link aria-current={section.href === current ? "page" : undefined} href={section.href} key={section.href}>
            {section.label}
          </Link>
        ))}
      </nav>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
    </>
  );
}

export function percent(part: number, whole: number) {
  return whole ? `${Math.round((part / whole) * 1000) / 10}%` : "—";
}
