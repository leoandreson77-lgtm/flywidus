"use client";

import { Sun, Sunrise, Sunset, Moon, RotateCcw } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency, formatDuration } from "@/lib/utils";

export type TimeBucket = "EARLY" | "MORNING" | "AFTERNOON" | "NIGHT";

export interface FlightFilterState {
  stops: number[]; // e.g., [0, 1, 2]
  airlines: string[];
  maxPrice: number;
  maxDuration: number;
  depBuckets: TimeBucket[];
  arrBuckets: TimeBucket[];
  refundableOnly: boolean;
}

interface AirlineStat {
  code: string;
  name: string;
  minPrice: number;
  count: number;
}

interface FlightFiltersProps {
  filters: FlightFilterState;
  onChange: (next: FlightFilterState) => void;
  onReset: () => void;
  priceBounds: [number, number];
  durationBounds: [number, number];
  airlineStats: AirlineStat[];
  currency: string;
}

const TIME_BUCKETS: Array<{ id: TimeBucket; label: string; sub: string; icon: typeof Sunrise }> = [
  { id: "EARLY", label: "Before 6 AM", sub: "00–06", icon: Sunrise },
  { id: "MORNING", label: "6 AM – 12 PM", sub: "06–12", icon: Sun },
  { id: "AFTERNOON", label: "12 PM – 6 PM", sub: "12–18", icon: Sunset },
  { id: "NIGHT", label: "After 6 PM", sub: "18–24", icon: Moon },
];

export function FlightFilters({
  filters,
  onChange,
  onReset,
  priceBounds,
  durationBounds,
  airlineStats,
  currency,
}: FlightFiltersProps) {
  function toggleItem<T>(list: T[], item: T): T[] {
    return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  }

  return (
    <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-6">
      <div className="flex items-center justify-between border-b pb-3">
        <h2 className="text-base font-extrabold text-slate-900">Filters</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onReset} className="text-blue-600 h-7 px-2">
          <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset All
        </Button>
      </div>

      {/* Stops */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Stops</h3>
        {[
          { value: 0, label: "Non-Stop" },
          { value: 1, label: "1 Stop" },
          { value: 2, label: "2+ Stops" },
        ].map((stop) => (
          <label key={stop.value} className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
            <span className="flex items-center gap-2.5">
              <Checkbox
                checked={filters.stops.includes(stop.value)}
                onCheckedChange={() =>
                  onChange({ ...filters, stops: toggleItem(filters.stops, stop.value) })
                }
              />
              {stop.label}
            </span>
          </label>
        ))}
      </div>

      {/* Price Range */}
      <div className="space-y-3 border-t pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Max Price</h3>
          <span className="text-sm font-bold text-slate-900 tabular-nums">
            {formatCurrency(filters.maxPrice, currency)}
          </span>
        </div>
        <Slider
          min={priceBounds[0]}
          max={Math.max(priceBounds[0] + 100, priceBounds[1])}
          step={100}
          value={[filters.maxPrice]}
          onValueChange={([val]) => {
            if (typeof val === "number") onChange({ ...filters, maxPrice: val });
          }}
        />
        <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
          <span>{formatCurrency(priceBounds[0], currency)}</span>
          <span>{formatCurrency(priceBounds[1], currency)}</span>
        </div>
      </div>

      {/* Departure Time */}
      <div className="space-y-2.5 border-t pt-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Departure Time</h3>
        <div className="grid grid-cols-2 gap-2">
          {TIME_BUCKETS.map((b) => {
            const Icon = b.icon;
            const active = filters.depBuckets.includes(b.id);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  onChange({ ...filters, depBuckets: toggleItem(filters.depBuckets, b.id) })
                }
                className={cn(
                  "rounded-xl border p-2 text-left transition-colors cursor-pointer",
                  active
                    ? "border-blue-600 bg-blue-50 text-blue-700"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                <Icon className="h-3.5 w-3.5 mb-1" />
                <div className="text-[11px] font-bold">{b.label}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Arrival Time */}
      <div className="space-y-2.5 border-t pt-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Arrival Time</h3>
        <div className="grid grid-cols-2 gap-2">
          {TIME_BUCKETS.map((b) => {
            const Icon = b.icon;
            const active = filters.arrBuckets.includes(b.id);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  onChange({ ...filters, arrBuckets: toggleItem(filters.arrBuckets, b.id) })
                }
                className={cn(
                  "rounded-xl border p-2 text-left transition-colors cursor-pointer",
                  active
                    ? "border-blue-600 bg-blue-50 text-blue-700"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                <Icon className="h-3.5 w-3.5 mb-1" />
                <div className="text-[11px] font-bold">{b.label}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Max Duration */}
      <div className="space-y-3 border-t pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Max Duration</h3>
          <span className="text-xs font-bold text-slate-900">{formatDuration(filters.maxDuration)}</span>
        </div>
        <Slider
          min={durationBounds[0]}
          max={Math.max(durationBounds[0] + 30, durationBounds[1])}
          step={15}
          value={[filters.maxDuration]}
          onValueChange={([val]) => {
            if (typeof val === "number") onChange({ ...filters, maxDuration: val });
          }}
        />
      </div>

      {/* Refundable */}
      <div className="border-t pt-4">
        <label className="flex items-center gap-2.5 text-sm font-semibold text-slate-700 cursor-pointer">
          <Checkbox
            checked={filters.refundableOnly}
            onCheckedChange={(checked) =>
              onChange({ ...filters, refundableOnly: checked === true })
            }
          />
          Refundable fares only
        </label>
      </div>

      {/* Airlines */}
      {airlineStats.length > 0 && (
        <div className="space-y-2.5 border-t pt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Airlines</h3>
          <div className="space-y-2">
            {airlineStats.map((airline) => (
              <label
                key={airline.code}
                className="flex items-center justify-between text-sm text-slate-700 cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <Checkbox
                    checked={filters.airlines.includes(airline.code)}
                    onCheckedChange={() =>
                      onChange({ ...filters, airlines: toggleItem(filters.airlines, airline.code) })
                    }
                  />
                  <span className="truncate">{airline.name}</span>
                </span>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {formatCurrency(airline.minPrice, currency)}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}

