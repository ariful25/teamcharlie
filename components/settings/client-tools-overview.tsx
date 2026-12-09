import Link from "next/link";

export type ClientToolRow = {
  provider: string;
  label: string;
  clients: { id: string; name: string; status: "NOT_CONNECTED" | "NEEDS_AUTHORIZATION" | "CONNECTED" | "ERROR" }[];
};

const STATUS: Record<string, { text: string; className: string }> = {
  CONNECTED: { text: "Set up", className: "border-success/30 text-success" },
  NEEDS_AUTHORIZATION: { text: "Needs sign-in", className: "border-warning/40 text-warning" },
  ERROR: { text: "Error", className: "border-danger/40 text-danger" },
};

// Settings, Integrations, Client tools: one list of the outside tools and
// which clients use each. Each client's tools are set on its own page; this
// is the overview so nobody has to open every client to find out.
export function ClientToolsOverview({ tools }: { tools: ClientToolRow[] }) {
  const used = tools.filter((t) => t.clients.length > 0);
  const unused = tools.filter((t) => t.clients.length === 0);
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        These are records of how each client is set up outside Charlie HQ. Charlie HQ doesn&apos;t connect to these tools
        itself. To change a client&apos;s tools, open the client and use Edit on its Tools card.
      </p>
      {used.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          No client has a tool recorded yet.
        </p>
      ) : (
        <ul className="divide-y divide-border/60 rounded-xl border border-border">
          {used.map((t) => (
            <li key={t.provider} className="space-y-2 p-3">
              <p className="text-sm font-semibold">
                {t.label} <span className="font-normal text-muted-foreground">· {t.clients.length} {t.clients.length === 1 ? "client" : "clients"}</span>
              </p>
              <ul className="flex flex-wrap gap-2">
                {t.clients.map((c) => {
                  const meta = STATUS[c.status];
                  return (
                    <li key={c.id}>
                      <Link
                        href={`/clients/${c.id}`}
                        className="inline-flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-xs hover:border-primary/50 hover:text-primary"
                      >
                        {c.name}
                        {meta && c.status !== "CONNECTED" && (
                          <span className={`rounded-md border px-1.5 text-[11px] ${meta.className}`}>{meta.text}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {unused.length > 0 && (
        <p className="text-xs text-muted-foreground">Not used by any client: {unused.map((t) => t.label).join(", ")}.</p>
      )}
    </div>
  );
}
