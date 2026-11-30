/**
 * Die App startet immer mit dem Dashboard (Startseite) — auch wenn der Browser
 * ein Lesezeichen oder einen wiederhergestellten Tab auf einer anderen Seite
 * öffnet. Nur beim Neuladen (F5) bleibt man, wo man ist.
 *
 * `navigationType` ist `PerformanceNavigationTiming.type` der Seitenladung:
 * "navigate" (Adresse, Lesezeichen, Link von außen, App-Start),
 * "back_forward" (u. a. Tab-Wiederherstellung), "reload", "prerender".
 */
export function shouldOpenDashboard(navigationType: string | undefined, pathname: string): boolean {
  if (pathname === "/") return false;
  return navigationType !== "reload";
}

/**
 * Server-Variante für den Proxy: Ist die Anfrage ein App-Start auf einer
 * anderen Seite als dem Dashboard? Dann leitet der Server gleich auf "/" um,
 * und die angefragte Seite (z. B. der Kalender) wird gar nicht erst gerendert.
 *
 * Erkennung über die Fetch-Metadata-Header des Browsers:
 * - `Sec-Fetch-Dest: document` + `Sec-Fetch-Mode: navigate` — eine echte
 *   Seitenladung, kein Prefetch oder RSC-Abruf der Client-Navigation.
 * - `Sec-Fetch-Site: none` — direkt geöffnet (Homescreen-Icon, Lesezeichen,
 *   Adresszeile), nicht per Link oder Weiterleitung aus der App.
 * - kein `Cache-Control: max-age=0`/`no-cache` — das schicken Browser beim
 *   Neuladen (F5), dann bleibt man auf der Seite.
 * Fehlen die Header (alte Browser), entscheidet das Inline-Skript im Browser.
 */
export function isAppLaunchRequest(headers: Headers, pathname: string): boolean {
  if (pathname === "/") return false;
  if (headers.get("sec-fetch-dest") !== "document") return false;
  if (headers.get("sec-fetch-mode") !== "navigate") return false;
  if (headers.get("sec-fetch-site") !== "none") return false;
  const cacheControl = headers.get("cache-control") ?? "";
  return !/max-age=0|no-cache/i.test(cacheControl);
}

/**
 * Inline-Skript für den Anfang des App-Layouts (Fallback zum Proxy, z. B. für
 * Tabs, die der Browser aus dem Cache wiederherstellt). Es läuft synchron, während der
 * Browser das HTML liest — also bevor die angefragte Seite (z. B. der Kalender)
 * gezeichnet wird. Ein Effekt nach der Hydration käme zu spät: Die Seite wäre
 * dann schon kurz zu sehen.
 *
 * React führt per `dangerouslySetInnerHTML` eingefügte Skripte bei
 * Client-Navigation nicht aus — es wirkt also nur bei einer echten Seitenladung.
 */
export const START_PAGE_SCRIPT = `try{var e=performance.getEntriesByType("navigation")[0];if((${shouldOpenDashboard.toString()})(e&&e.type,location.pathname))location.replace("/")}catch(_){}`;
