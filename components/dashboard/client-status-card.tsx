"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Badge, statusTone } from "@/components/ui/badge";

export function ClientStatusCard({
  id,
  name,
  status,
  completedTasks,
  totalTasks,
  followUps,
}: {
  id: string;
  name: string;
  status: string;
  completedTasks: number;
  totalTasks: number;
  followUps: number;
}) {
  return (
    <Link href={`/clients/${id}`} className="block h-full">
      <motion.div
        whileHover={{ y: -3 }}
        className="glass flex h-full cursor-pointer flex-col gap-3 rounded-2xl px-5 py-3 shadow-card transition-shadow hover:shadow-glow-sm"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="truncate text-sm font-semibold">{name}</h3>
          <Badge tone={statusTone(status)}>{status.charAt(0) + status.slice(1).toLowerCase().replace("_", " ")}</Badge>
        </div>
        <div>
          <div className="flex items-baseline justify-between text-xs text-muted-foreground">
            {totalTasks === 0 ? (
              <span>No tasks today</span>
            ) : (
              <span>
                <span className="font-display text-base font-semibold text-foreground">{completedTasks}</span> of {totalTasks} task
                {totalTasks === 1 ? "" : "s"} done
              </span>
            )}
            <span className={followUps > 0 ? "font-medium text-info" : ""}>
              {followUps} follow-up{followUps === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      </motion.div>
    </Link>
  );
}
