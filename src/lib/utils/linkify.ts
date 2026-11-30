export type TextSegment = { type: "text"; value: string } | { type: "link"; value: string; href: string };

// http(s)://… oder www.… bis zum nächsten Leerzeichen
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
// Satzzeichen am Ende gehören meist nicht zur URL („siehe https://x.de.“)
const TRAILING_PUNCT = /[.,;:!?'"]+$/;

/** Zerlegt Freitext in Text- und Link-Segmente (für klickbare URLs in Notizen). */
export function splitLinks(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    let url = match[0].replace(TRAILING_PUNCT, "");
    // schließende Klammer nur behalten, wenn sie in der URL auch geöffnet wurde
    while (url.endsWith(")") && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) {
      url = url.slice(0, -1).replace(TRAILING_PUNCT, "");
    }
    const start = match.index;
    if (start > last) segments.push({ type: "text", value: text.slice(last, start) });
    segments.push({ type: "link", value: url, href: /^https?:\/\//i.test(url) ? url : `https://${url}` });
    last = start + url.length;
  }
  if (last < text.length) segments.push({ type: "text", value: text.slice(last) });
  return segments;
}
