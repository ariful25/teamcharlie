import Link from "next/link";
import { Radar } from "lucide-react";
import { PRODUCT_NAME } from "@/lib/brand";
import { LEGAL, legalDate } from "@/lib/legal";

// Frame for /privacy and /terms: public, readable at any width, same dark
// glass look as the sign-in pages. Sections come in as children.
export function LegalPage({ title, intro, children }: { title: string; intro: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-screen px-5 py-14">
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute -top-40 left-1/4 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
      </div>
      <article className="glass mx-auto max-w-3xl space-y-8 rounded-3xl p-8 md:p-14">
        <header className="space-y-3">
          <Link href="/login" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15">
              <Radar className="h-4 w-4 text-primary" />
            </span>
            {PRODUCT_NAME}
          </Link>
          <h1 className="font-display text-3xl font-semibold tracking-tight [font-stretch:112%]">{title}</h1>
          <p className="text-sm text-muted-foreground">Last updated {legalDate(LEGAL.updated)}</p>
          <div className="max-w-[68ch] text-base text-muted-foreground">{intro}</div>
        </header>
        <div className="space-y-8">{children}</div>
        <footer className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border/60 pt-5 text-sm text-muted-foreground">
          <Link href="/privacy" className="hover:text-foreground">
            Privacy policy
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms of service
          </Link>
          <a href={`mailto:${LEGAL.contactEmail}`} className="hover:text-foreground">
            {LEGAL.contactEmail}
          </a>
        </footer>
      </article>
    </div>
  );
}

export function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8 space-y-3">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      <div className="max-w-[68ch] space-y-3 text-sm leading-relaxed text-muted-foreground [&_b]:font-medium [&_b]:text-foreground [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export function Mail() {
  return (
    <a href={`mailto:${LEGAL.contactEmail}`} className="text-primary hover:underline">
      {LEGAL.contactEmail}
    </a>
  );
}
