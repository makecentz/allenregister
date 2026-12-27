import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ACCOUNT_HOLD_PATH, isOpenToHeldAccounts } from "@/lib/account-hold";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const { pathname } = request.nextUrl;
  const onHoldPage = pathname === ACCOUNT_HOLD_PATH;
  if (isOpenToHeldAccounts(pathname) && !onHoldPage) return response;
  if (!data?.claims) return onHoldPage ? sendTo("/", request, response) : response;

  // Staff flagged this account: show only the "please call the office" page.
  // If the check itself fails, let people through rather than close the site.
  const { data: onHold, error } = await supabase.rpc("my_account_on_hold");
  if (error) console.error("Could not check for an account flag:", error.message);
  if (onHold === true) return onHoldPage ? response : sendTo(ACCOUNT_HOLD_PATH, request, response);
  return onHoldPage ? sendTo("/account", request, response) : response;
}

function sendTo(path: string, request: NextRequest, response: NextResponse) {
  // A form on a page that was already open runs as a background request. Next
  // reads where to go next from this header; an ordinary redirect would show
  // its "page couldn't load" screen instead.
  const redirected = request.headers.has("next-action")
    ? new NextResponse(null, { headers: { "x-action-redirect": `${path};replace` } })
    : NextResponse.redirect(new URL(path, request.url), 303);
  // Keep any session cookies that were just refreshed.
  response.cookies.getAll().forEach((cookie) => redirected.cookies.set(cookie));
  redirected.headers.set("Cache-Control", "private, no-store");
  return redirected;
}
