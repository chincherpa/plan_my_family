import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { isAppLaunchRequest } from "@/lib/startPage";

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const { url, key } = getSupabaseConfig();
  const supabase = createServerClient(
    url,
    key,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getClaims() prüft das JWT lokal (Signaturschlüssel werden gecacht) und
  // frischt die Sitzung bei Bedarf auf. getUser() fragte bei jeder Navigation
  // den Supabase-Auth-Server ab – ein voller Netzwerk-Roundtrip pro Seitenwechsel.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims ?? null;

  const isAuthPage = request.nextUrl.pathname.startsWith("/login");

  // API-Routen prüfen die Anmeldung selbst und antworten mit 401 statt Redirect.
  const isApi = request.nextUrl.pathname.startsWith("/api/");

  if (!user && !isAuthPage && !isApi) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && isAuthPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // App-Start auf einer Unterseite (Lesezeichen, Homescreen-Icon): gleich zum
  // Dashboard, statt erst die Unterseite zu rendern.
  if (user && !isApi && isAppLaunchRequest(request.headers, request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // Von Supabase aufgefrischte Sitzungs-Cookies nicht verlieren
    supabaseResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
