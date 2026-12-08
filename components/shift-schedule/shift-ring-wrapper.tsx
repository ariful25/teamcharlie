"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronLeft, ChevronRight, Orbit } from "lucide-react";
import { Card } from "@/components/ui/card";
import { IconTooltip } from "@/components/ui/tooltip";

const KEY = "schedule:day-ring-open";
import type { RingShift, RingChip } from "./shift-ring";

const ShiftRing = dynamic(() => import("./shift-ring"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[340px] w-full items-center justify-center text-sm text-muted-foreground">
      Loading shift ring...
    </div>
  ),
});

export function ShiftRingWrapper({
  shifts,
  chips,
  dayLabel,
  dateLabel,
  onPrevDay,
  onNextDay,
}: {
  shifts: RingShift[];
  chips: RingChip[];
  dayLabel: string;
  dateLabel: string;
  onPrevDay: () => void;
  onNextDay: () => void;
}) {
  // Closed by default (remembered per browser): the grid below is the
  // working view, the ring is an overview. The 3D code loads only when opened.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(localStorage.getItem(KEY) === "1"), []);
  function toggle() {
    setOpen((v) => {
      localStorage.setItem(KEY, v ? "0" : "1");
      return !v;
    });
  }

  return (
    // 3D is decorative only: hidden below lg, the 2D grid underneath always works without it.
    <Card className="hidden overflow-hidden lg:block">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-3 px-5 py-3 text-left">
        <Orbit className="h-4 w-4 text-primary" />
        <span className="text-sm font-semibold">Day view</span>
        <span className="text-xs text-muted-foreground">
          {dayLabel}, {dateLabel}
        </span>
        <ChevronDown className={`ml-auto h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="relative">
          <IconTooltip label="Previous day">
            <button
              onClick={onPrevDay}
              aria-label="Previous day"
              className="absolute left-3 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/30 p-2 text-white/80 backdrop-blur hover:bg-black/50 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </IconTooltip>
          <IconTooltip label="Next day">
            <button
              onClick={onNextDay}
              aria-label="Next day"
              className="absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/30 p-2 text-white/80 backdrop-blur hover:bg-black/50 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </IconTooltip>
          <ShiftRing shifts={shifts} chips={chips} dayLabel={dayLabel} dateLabel={dateLabel} />
        </div>
      )}
    </Card>
  );
}
