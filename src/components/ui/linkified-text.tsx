import { splitLinks } from "@/lib/utils/linkify";

/** Gibt Freitext aus und macht enthaltene URLs zu klickbaren Links (öffnen in neuem Tab). */
export default function LinkifiedText({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((seg, i) =>
        seg.type === "link" ? (
          <a
            key={i}
            href={seg.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="break-all text-[var(--primary)] underline underline-offset-2 hover:opacity-80"
          >
            {seg.value}
          </a>
        ) : (
          <span key={i}>{seg.value}</span>
        )
      )}
    </>
  );
}
