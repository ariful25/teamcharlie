import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getScope, inSquad } from "@/lib/scope";
import { permissions } from "@/lib/auth";
import { getPerformance } from "@/lib/performance/queries";
import { PERIODS, type PeriodKey } from "@/lib/performance/calc";
import { PerformanceDashboard } from "@/components/performance/performance-dashboard";

export default async function PerformancePage(props: { searchParams: Promise<{ clientId?: string; period?: string }> }) {
  const searchParams = await props.searchParams;
  const user = await getCurrentUser();
  // Revenue: the people who manage listings, not every employee.
  if (!permissions.canManageKnowledgeBase(user.role)) notFound();
  const scope = await getScope(user);
  const clients = await prisma.client.findMany({ where: { ...inSquad(scope), active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const period = (PERIODS.find((p) => p.key === searchParams.period)?.key ?? "last30") as PeriodKey;
  const clientId = clients.some((c) => c.id === searchParams.clientId) ? searchParams.clientId! : null;
  const data = await getPerformance(scope, clientId, period);

  return (
    <PerformanceDashboard
      clients={clients}
      clientId={clientId}
      period={period}
      range={data.range}
      rows={data.rows}
      total={data.total}
      currency={data.currency}
      calendarsConnected={data.calendarsConnected}
      marketSource={data.marketSource}
    />
  );
}
