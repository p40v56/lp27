import { useId, type ReactNode } from "react";
import { CircleCheck, CircleDashed, type LucideIcon } from "lucide-react";

/**
 * The top of an administration page: its title, one line saying what the page
 * is for, and on the other side what acts on the whole page.
 */
export function PageHead({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="admin-page-head">
      <div className="admin-page-title">
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </div>
      {children && <div className="admin-page-actions">{children}</div>}
    </div>
  );
}

/**
 * One subject of a page, framed: a band with its icon and its name, then its
 * content. Every page of the administration is a stack of these, so the eye
 * finds a subject by its band wherever it is.
 */
export function Panel({
  title,
  icon: Icon,
  aside,
  note,
  flush,
  className,
  children,
}: {
  title: string;
  icon: LucideIcon;
  /** What acts on this subject alone, at the end of the band. */
  aside?: ReactNode;
  /** One line under the band saying what the subject is for. */
  note?: ReactNode;
  /** Rows that run from edge to edge bring their own spacing. */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`admin-panel${className ? ` ${className}` : ""}`} aria-labelledby={id}>
      <header className="admin-panel-head">
        <Icon aria-hidden="true" />
        <h3 id={id}>{title}</h3>
        {aside && <div className="admin-panel-aside">{aside}</div>}
      </header>
      <div className="admin-panel-body" data-flush={flush ? "true" : undefined}>
        {note && <p className="admin-panel-note">{note}</p>}
        {children}
      </div>
    </section>
  );
}

/** A short word on a tinted pill: where something stands. */
export function Badge({
  tone,
  children,
}: {
  tone: "done" | "partial" | "waiting" | "plain";
  children: ReactNode;
}) {
  return (
    <span className="admin-badge" data-tone={tone}>
      {children}
    </span>
  );
}

/** One thing that is in place or not, said in a line: what is done, or what is still to do. */
export function Proof({ done, yes, no }: { done: boolean; yes: string; no: string }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      {done ? (
        <>
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            <span className="sr-only">Fait : </span>
            {yes}
          </span>
        </>
      ) : (
        <>
          <CircleDashed
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span>
            <span className="sr-only">À faire : </span>
            {no}
          </span>
        </>
      )}
    </p>
  );
}
