import { Building2 } from "lucide-react";
import { getCurrentUser, can } from "@/lib/session";
import { getScope } from "@/lib/scope";
import { ClientStatusCard } from "@/components/dashboard/client-status-card";
import { AddClientWizard } from "@/components/clients/add-client-wizard";
import { getDashboardData } from "@/lib/queries/dashboard";

export default async function ClientsIndexPage() {
  const currentUser = await getCurrentUser();
  const { clientStats } = await getDashboardData(await getScope(currentUser));
  const canManageClients = can(currentUser, "manageClients");
  const wizard = <AddClientWizard canCreateSheet={can(currentUser, "manageGoogleSheets")} canPickIntegrations={can(currentUser, "manageIntegrations")} />;

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Clients</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your team&apos;s active client roster.</p>
        </div>
        {canManageClients && wizard}
      </div>
      {clientStats.length === 0 ? (
        <div className="glass flex flex-col items-center gap-3 rounded-2xl p-12 text-center shadow-card">
          <Building2 className="h-8 w-8 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">No clients yet</p>
            <p className="mt-1 text-xs text-muted-foreground">Create your first client workspace to get started.</p>
          </div>
          {canManageClients && wizard}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {clientStats.map((c) => (
            <ClientStatusCard key={c.id} {...c} />
          ))}
        </div>
      )}
    </div>
  );
}
