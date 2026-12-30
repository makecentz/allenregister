import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { GET as access } from "@/app/account/access/route";
import { GET as confirm } from "@/app/auth/confirm/route";

const { createUser, login, role, claims, verify, eq, signOut } = vi.hoisted(() => ({
  createUser: vi.fn(),
  login: vi.fn(),
  signOut: vi.fn(),
  role: vi.fn(),
  claims: vi.fn(),
  verify: vi.fn(),
  eq: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ auth: { admin: { createUser } } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { signInWithPassword: login, getClaims: claims, verifyOtp: verify, signOut },
    from: () => ({ select: () => ({ eq }) }),
  }),
}));

const user = { id: "customer" };
const origin = "https://portal.example";
function submit(changes: Record<string, string> = {}, source = origin) {
  return POST(
    new NextRequest(origin + "/auth/signup", {
      method: "POST",
      headers: { origin: source },
      body: new URLSearchParams({
        fullName: "  Maya Bennett ",
        email: " Maya@EXAMPLE.com ",
        password: " example secret ",
        legalAccepted: "yes",
        ...changes,
      }),
    }),
  );
}
function location(response: Response) {
  return new URL(response.headers.get("location")!);
}

beforeEach(() => {
  vi.clearAllMocks();
  createUser.mockResolvedValue({ data: { user }, error: null });
  login.mockResolvedValue({ data: { user, session: { user } }, error: null });
  role.mockResolvedValue({ data: null });
  eq.mockReturnValue({ maybeSingle: role });
  claims.mockResolvedValue({ data: { claims: { sub: user.id } } });
  verify.mockResolvedValue({ data: { user }, error: null });
});

describe("signup by form", () => {
  it("creates a new customer and signs them in immediately, ignoring any submitted role", async () => {
    const response = await submit({ role: "super_admin", userId: "another" });
    expect(response.status).toBe(303);
    expect(location(response).href).toBe(origin + "/account");
    const credentials = { email: "maya@example.com", password: " example secret " };
    expect(createUser).toHaveBeenCalledWith({
      ...credentials,
      email_confirm: true,
      user_metadata: { full_name: "Maya Bennett" },
    });
    expect(login).toHaveBeenCalledWith(credentials);
    expect(eq).toHaveBeenCalledWith("user_id", user.id);
  });

  it("takes a customer coming from a staff link to their personal account while awaiting promotion", async () => {
    expect(location(await submit({ next: "/admin/staff" })).pathname).toBe("/account");
  });

  it("accepts a form posted to the original local host when Next normalizes its URL", async () => {
    const source = "http://127.0.0.1:3499";
    const request = new NextRequest("http://localhost:3499/auth/signup", {
      method: "POST",
      headers: { origin: source, host: "127.0.0.1:3499" },
      body: new URLSearchParams({
        fullName: "Maya",
        email: "maya@example.com",
        password: "test password",
        legalAccepted: "yes",
      }),
    });
    expect(location(await POST(request)).href).toBe(source + "/account");
  });

  it("ends an unexpected session before redirecting to sign in", async () => {
    const other = { id: "different-user" };
    login.mockResolvedValue({ data: { user: other, session: { user: other } }, error: null });
    expect(location(await submit()).pathname).toBe("/login");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(eq).not.toHaveBeenCalled();
  });

  it("returns someone who started at checkout to their purchase", async () => {
    const next = "/checkout?camp=1#pay";
    expect(location(await submit({ next })).href).toBe(origin + next);
  });

  it.each(["//other.example", "/\\other.example", "/\t/other.example"])(
    "rejects external redirects via %s",
    async (next) => {
      expect(location(await submit({ next })).href).toBe(origin + "/account");
    },
  );

  it.each([
    ["legalAccepted", ""],
    ["fullName", " "],
    ["password", "short"],
    ["email", "invalid"],
  ])("validates the request before account creation (%o)", async (field, value) => {
    expect(location(await submit({ [field]: value })).pathname).toBe("/signup");
    expect(createUser).not.toHaveBeenCalled();
  });

  it("refuses cross-site submissions", async () => {
    expect((await submit({}, "https://other.example")).status).toBe(403);
    expect(createUser).not.toHaveBeenCalled();
  });

  it("never signs in or changes an existing user via signup", async () => {
    createUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists" } });
    const url = location(await submit());
    expect(url.pathname).toBe("/signup");
    expect(url.searchParams.get("error")).toContain("reset your password");
    expect(login).not.toHaveBeenCalled();
  });

  it("offers sign-in if the new session could not be created", async () => {
    login.mockResolvedValue({ data: { user: null, session: null }, error: { message: "offline" } });
    const url = location(await submit({ next: "/camp" }));
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("next")).toBe("/camp");
    expect(url.searchParams.get("error")).toContain("account was created");
  });
});

describe("dashboard access", () => {
  it("checks the signed-in person's current role, including a promotion during their session", async () => {
    const customer = await access();
    expect(customer.headers.get("Cache-Control")).toContain("no-store");
    expect(await customer.json()).toEqual({ dashboard: "/account" });
    role.mockResolvedValue({ data: { role: "admin" } });
    expect(await (await access()).json()).toEqual({ dashboard: "/admin" });
    expect(eq).toHaveBeenCalledWith("user_id", user.id);
  });

  it("cannot look up roles without a session", async () => {
    claims.mockResolvedValue({ data: null });
    expect((await access()).status).toBe(401);
    expect(eq).not.toHaveBeenCalled();
  });

  it("sends staff using a legacy confirmation to admin and keeps recovery links working", async () => {
    role.mockResolvedValue({ data: { role: "super_admin" } });
    const path = origin + "/auth/confirm?token_hash=token&type=";
    expect(location(await confirm(new NextRequest(path + "signup"))).pathname).toBe("/admin");
    expect(location(await confirm(new NextRequest(path + "recovery&next=/update-password"))).pathname).toBe(
      "/update-password",
    );
  });
});
