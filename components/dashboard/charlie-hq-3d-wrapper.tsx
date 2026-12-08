"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, Orbit } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { ClientNode } from "./charlie-hq-3d";

const CharlieHq3D = dynamic(() => import("./charlie-hq-3d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[300px] w-full items-center justify-center text-sm text-muted-foreground">
      Loading map...
    </div>
  ),
});

const KEY = "dashboard:client-map-open";

export function CharlieHq3DWrapper({ nodes, teamName }: { nodes: ClientNode[]; teamName: string }) {
  // Closed by default: the map is a nice overview, not daily work, so it
  // shouldn't push the page down. The 3D bundle only loads once opened.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(localStorage.getItem(KEY) === "1"), []);
  function toggle() {
    setOpen((v) => {
      localStorage.setItem(KEY, v ? "0" : "1");
      return !v;
    });
  }

  return (
    // Desktop only: the 3D scene is too heavy for phones.
    <Card className="hidden overflow-hidden lg:block">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-3 px-5 py-3 text-left">
        <Orbit className="h-4 w-4 text-primary" />
        <span className="text-sm font-semibold">{teamName} client map</span>
        <span className="text-xs text-muted-foreground">
          {nodes.length} client{nodes.length === 1 ? "" : "s"}
        </span>
        <ChevronDown className={`ml-auto h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="px-5 pb-5">
          <CharlieHq3D nodes={nodes} teamName={teamName} />
        </div>
      )}
    </Card>
  );
}
