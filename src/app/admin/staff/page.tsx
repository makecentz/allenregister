import Link from "next/link";
import {
  addAdmin,
  removeAdmin,
  sendAdminPasswordReset,
  setAdminPassword,
  updateAccount,
  updateAdmin,
} from "@/app/admin/staff/actions";
import {
  PERMISSION_GROUPS,
  permissionLabel,
  roleLabel,
  type Permission,
  type StaffRole,
} from "@/lib/permissions";
import { requireSuperAdmin } from "@/lib/staff-access";

export const instant = false;

type StaffRow = { user_id: string; role: StaffRole; created_at: string };

function formatSince(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "an unknown date"
    : new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(date);
}

function PermissionFields({
  role,
  granted,
  idPrefix,
}: {
  role: StaffRole;
  granted: readonly string[];
  idPrefix: string;
}) {
  return (
    <>
      <fieldset className="admin-checkboxes staff-role-choice">
        <legend>Access level</legend>
        <label>
          <input defaultChecked={role === "admin"} name="role" type="radio" value="admin" />
          Admin: only the permissions ticked below
        </label>
        <label>
          <input defaultChecked={role === "super_admin"} name="role" type="radio" value="super_admin" />
          Super user: everything, including managing admins
        </label>
      </fieldset>
      <div className="permission-groups">
        {PERMISSION_GROUPS.map((group) => (
          <fieldset className="permission-group" key={group.title}>
            <legend>{group.title}</legend>
            {group.permissions.map((permission) => {
              const id = `${idPrefix}-${permission.key}`;
              return (
                <label className="permission-option" htmlFor={id} key={permission.key}>
                  <input
                    defaultChecked={granted.includes(permission.key)}
                    id={id}
                    name="permission"
                    type="checkbox"
                    value={permission.key}
                  />
                  <span>
                    <strong>{permission.label}</strong>
                    <small>{permission.help}</small>
                  </span>
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
    </>
  );
}

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const { supabase, userId } = await requireSuperAdmin("/admin/staff");

  // Names and emails come from a super-user-only database function, so the
  // page does not depend on the service role key. Problems are shown on the
  // page instead of crashing it.
  const problems: string[] = [];
  type DirectoryRow = StaffRow & {
    email: string | null;
    full_name: string | null;
    permissions: string[] | null;
  };
  const { data: directory, error: directoryError } = await supabase.rpc("staff_directory");
  let people: (StaffRow & { email: string; name: string | null; permissions: Permission[] })[];
  if (!directoryError) {
    people = ((directory ?? []) as DirectoryRow[]).map((row) => ({
      user_id: row.user_id,
      role: row.role,
      created_at: row.created_at,
      email: row.email ?? row.user_id,
      name: row.full_name || null,
      permissions: (row.permissions ?? []) as Permission[],
    }));
  } else {
    // The staff_directory update has not been run in Supabase yet.
    problems.push(
      `Names and emails need the latest database update (20261202120000_staff_directory.sql): ${directoryError.message}`,
    );
    const [{ data: roleRows }, { data: grantRows }] = await Promise.all([
      supabase.from("staff_roles").select("user_id,role,created_at").order("created_at"),
      supabase.from("staff_permissions").select("user_id,permission"),
    ]);
    const grants = new Map<string, Permission[]>();
    for (const row of grantRows ?? []) {
      const list = grants.get(row.user_id) ?? [];
      list.push(row.permission as Permission);
      grants.set(row.user_id, list);
    }
    people = ((roleRows ?? []) as StaffRow[]).map((row) => ({
      ...row,
      email: row.user_id,
      name: null,
      permissions: grants.get(row.user_id) ?? [],
    }));
  }
  if (problems.length) console.error("[admin/staff]", problems);
  people.sort((a, b) =>
    a.role === b.role
      ? (a.name ?? a.email).localeCompare(b.name ?? b.email)
      : a.role === "super_admin"
        ? -1
        : 1,
  );

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Super user</p>
          <h1>Admins &amp; permissions</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/audit-log?area=staff_permissions">
            Access history
          </Link>
          <Link className="admin-home" href="/admin">
            Admin dashboard
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        Make an existing account an admin and choose exactly what they can do.
        Admins only see the parts of the staff portal they have permission
        for, and the database refuses anything else. Every change here is
        recorded in the audit log.
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      {problems.length ? (
        <p className="form-error">
          {problems.join(" · ")}
        </p>
      ) : null}

      <section className="report-section">
        <div className="report-heading">
          <div>
            <p className="eyebrow">Current access</p>
            <h2>{people.length} staff {people.length === 1 ? "account" : "accounts"}</h2>
          </div>
        </div>
        <div className="staff-list">
          {people.map((person) => (
            <article className="staff-card" key={person.user_id}>
              <div className="staff-card-head">
                <div>
                  <strong>{person.name || person.email}</strong>
                  {person.name ? <span>{person.email}</span> : null}
                </div>
                <span className={`staff-role-badge ${person.role}`}>{roleLabel(person.role)}</span>
              </div>
              <p className="staff-card-permissions">
                {person.role === "super_admin"
                  ? "Full access to everything, including this page."
                  : person.permissions.length
                    ? person.permissions
                        .map((key) => permissionLabel(key))
                        .sort((a, b) => a.localeCompare(b))
                        .join(" · ")
                    : "No permissions yet."}
              </p>
              <p className="admin-row-note">
                Since{" "}
                {formatSince(person.created_at)}
              </p>
              <details className="staff-card-edit">
                <summary>Edit name, email and password</summary>
                <form className="admin-form staff-form" action={updateAccount}>
                  <input name="userId" type="hidden" value={person.user_id} />
                  <label>
                    Name
                    <input defaultValue={person.name ?? ""} name="fullName" required type="text" />
                  </label>
                  <label>
                    Sign-in email
                    <input
                      autoComplete="off"
                      defaultValue={person.email.includes("@") ? person.email : ""}
                      name="email"
                      required
                      type="email"
                    />
                  </label>
                  <p className="admin-row-note">
                    A new email takes effect straight away; they sign in with it
                    next time, using the same password.
                  </p>
                  <button className="button button-primary">Save name and email</button>
                </form>
                <form className="admin-form staff-form" action={setAdminPassword}>
                  <input name="userId" type="hidden" value={person.user_id} />
                  <label>
                    Set a new password
                    <input autoComplete="new-password" minLength={8} name="password" required type="text" />
                  </label>
                  <p className="admin-row-note">
                    Works straight away, with no email. Tell them the new password yourself.
                  </p>
                  <button className="button button-primary">Save new password</button>
                </form>
                <form action={sendAdminPasswordReset} className="staff-remove">
                  <input name="userId" type="hidden" value={person.user_id} />
                  <button className="admin-home">Send password reset email</button>
                </form>
              </details>
              {person.user_id === userId ? (
                <p className="admin-row-note">This is your account.</p>
              ) : (
                <details className="staff-card-edit">
                  <summary>Change access</summary>
                  <form className="admin-form staff-form" action={updateAdmin}>
                    <input name="userId" type="hidden" value={person.user_id} />
                    <PermissionFields
                      granted={person.permissions}
                      idPrefix={person.user_id}
                      role={person.role}
                    />
                    <button className="button button-primary">Save access</button>
                  </form>
                  <form action={removeAdmin} className="staff-remove">
                    <input name="userId" type="hidden" value={person.user_id} />
                    <button className="admin-home">Remove all staff access</button>
                  </form>
                </details>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="report-section">
        <div className="report-heading">
          <div>
            <p className="eyebrow">Add someone</p>
            <h2>Make an account an admin</h2>
          </div>
        </div>
        <form className="admin-form staff-form" action={addAdmin}>
          <label>
            Email of an existing Allens Lane account
            <input autoComplete="off" name="email" required type="email" />
          </label>
          <p className="admin-row-note">
            They need to sign up on the site first. Next time they sign in,
            they will see an Admin link with only what you allow.
          </p>
          <PermissionFields granted={[]} idPrefix="new" role="admin" />
          <button className="button button-primary">Add admin</button>
        </form>
      </section>
    </main>
  );
}
