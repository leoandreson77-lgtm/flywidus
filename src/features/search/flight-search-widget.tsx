"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Calendar, Plus, Search, Trash2, Users } from "lucide-react";
import { addDays, format } from "date-fns";
import { AirportAutocomplete } from "@/features/search/airport-autocomplete";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { CABIN_CLASS_LABELS, MAX_MULTI_CITY_LEGS, MAX_PASSENGERS_PER_BOOKING } from "@/config/constants";
import { cn } from "@/lib/utils";
import type { CabinClass, SearchLeg, TripType } from "@/types/flight";

interface FlightSearchWidgetProps {
  initialTripType?: TripType;
  initialLegs?: SearchLeg[];
  initialAdults?: number;
  initialChildren?: number;
  initialInfants?: number;
  initialCabin?: CabinClass;
  initialDirectOnly?: boolean;
  compact?: boolean;
  onSearchSubmit?: () => void;
}

function defaultDate(daysOffset: number): string {
  return format(addDays(new Date(), daysOffset), "yyyy-MM-dd");
}

export function FlightSearchWidget({
  initialTripType = "ONE_WAY",
  initialLegs,
  initialAdults = 1,
  initialChildren = 0,
  initialInfants = 0,
  initialCabin = "ECONOMY",
  initialDirectOnly = false,
  compact = false,
  onSearchSubmit,
}: FlightSearchWidgetProps) {
  const router = useRouter();
  const minToday = defaultDate(0);

  const [tripType, setTripType] = useState<TripType>(initialTripType);
  const [legs, setLegs] = useState<SearchLeg[]>(
    initialLegs?.length
      ? initialLegs
      : [
          { origin: "DEL", destination: "BOM", departureDate: defaultDate(7) },
          { origin: "BOM", destination: "DEL", departureDate: defaultDate(11) },
        ]
  );
  const [adults, setAdults] = useState(initialAdults);
  const [children, setChildren] = useState(initialChildren);
  const [infants, setInfants] = useState(initialInfants);
  const [cabinClass, setCabinClass] = useState<CabinClass>(initialCabin);
  const [directOnly, setDirectOnly] = useState(initialDirectOnly);
  const [specialFare, setSpecialFare] = useState<"REGULAR" | "STUDENT" | "ARMED" | "SENIOR">("REGULAR");
  const [travellerOpen, setTravellerOpen] = useState(false);

  const totalTravellers = adults + children + infants;

  function updateLeg(index: number, patch: Partial<SearchLeg>) {
    setLegs((prev) =>
      prev.map((leg, i) => {
        if (i !== index) return leg;
        const updated = { ...leg, ...patch };
        return updated;
      })
    );
  }

  function swapFirstLeg() {
    setLegs((prev) => {
      const first = prev[0];
      if (!first) return prev;
      const next = [...prev];
      next[0] = { ...first, origin: first.destination, destination: first.origin };
      if (tripType === "ROUND_TRIP" && next[1]) {
        next[1] = { ...next[1], origin: first.origin, destination: first.destination };
      }
      return next;
    });
  }

  function handleTripTypeChange(nextType: TripType) {
    setTripType(nextType);
    if (nextType === "ROUND_TRIP" && legs.length < 2) {
      const first = legs[0] ?? { origin: "DEL", destination: "BOM", departureDate: defaultDate(7) };
      setLegs([
        first,
        {
          origin: first.destination,
          destination: first.origin,
          departureDate: defaultDate(10),
        },
      ]);
    }
    if (nextType === "MULTI_CITY" && legs.length < 2) {
      const first = legs[0] ?? { origin: "DEL", destination: "BOM", departureDate: defaultDate(7) };
      setLegs([
        first,
        { origin: first.destination, destination: "BLR", departureDate: defaultDate(10) },
      ]);
    }
  }

  function handleSearch() {
    const activeLegs =
      tripType === "ONE_WAY"
        ? [legs[0]!]
        : tripType === "ROUND_TRIP"
        ? [
            legs[0]!,
            {
              origin: legs[0]!.destination,
              destination: legs[0]!.origin,
              departureDate:
                legs[1] && legs[1].departureDate >= legs[0]!.departureDate
                  ? legs[1].departureDate
                  : legs[0]!.departureDate,
            },
          ]
        : legs;

    const params = new URLSearchParams({
      tripType,
      from: activeLegs[0]!.origin,
      to: activeLegs[0]!.destination,
      date: activeLegs[0]!.departureDate,
      adults: String(adults),
      children: String(children),
      infants: String(infants),
      cabin: cabinClass,
      direct: String(directOnly),
    });

    if (tripType === "ROUND_TRIP" && activeLegs[1]) {
      params.set("returnDate", activeLegs[1].departureDate);
    }

    if (tripType === "MULTI_CITY") {
      params.set("legs", JSON.stringify(activeLegs));
    }

    onSearchSubmit?.();
    router.push(`/flights/search?${params.toString()}`);
  }

  return (
    <div
      className={cn(
        "rounded-2xl border",
        compact
          ? "bg-white p-4 shadow-xl shadow-slate-900/10 border-slate-200/80"
          : "flywidus-glass-card p-5 sm:p-7 shadow-2xl shadow-slate-950/25 border-white/60 ring-1 ring-white/40"
      )}
    >
      {/* Top Row: Trip Type & Direct Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {(
            [
              { id: "ONE_WAY", label: "One Way" },
              { id: "ROUND_TRIP", label: "Round Trip" },
              { id: "MULTI_CITY", label: "Multi City" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTripTypeChange(tab.id)}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-bold transition-all cursor-pointer",
                tripType === tab.id
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer">
          <Checkbox
            checked={directOnly}
            onCheckedChange={(checked) => setDirectOnly(checked === true)}
          />
          Non-stop flights only
        </label>
      </div>

      {/* Main Search Inputs */}
      {tripType !== "MULTI_CITY" ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 items-stretch">
          {/* From + Swap + To */}
          <div className="lg:col-span-5 relative grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AirportAutocomplete
              label="From"
              value={legs[0]?.origin ?? "DEL"}
              excludeIata={legs[0]?.destination}
              compact={compact}
              onChange={(code) => {
                updateLeg(0, { origin: code });
                if (tripType === "ROUND_TRIP" && legs[1]) {
                  updateLeg(1, { destination: code });
                }
              }}
            />

            <button
              type="button"
              onClick={swapFirstLeg}
              aria-label="Swap origin and destination"
              className="hidden sm:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-600 shadow-md hover:bg-blue-50 hover:scale-105 transition-transform cursor-pointer"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>

            <AirportAutocomplete
              label="To"
              value={legs[0]?.destination ?? "BOM"}
              excludeIata={legs[0]?.origin}
              compact={compact}
              onChange={(code) => {
                updateLeg(0, { destination: code });
                if (tripType === "ROUND_TRIP" && legs[1]) {
                  updateLeg(1, { origin: code });
                }
              }}
            />
          </div>

          {/* Dates */}
          <div className="lg:col-span-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 hover:border-blue-400">
              <label className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <Calendar className="h-3 w-3 text-blue-600" /> Departure
              </label>
              <input
                type="date"
                min={minToday}
                value={legs[0]?.departureDate ?? defaultDate(7)}
                onChange={(e) => {
                  const newDep = e.target.value;
                  updateLeg(0, { departureDate: newDep });
                  if (legs[1] && legs[1].departureDate < newDep) {
                    updateLeg(1, { departureDate: newDep });
                  }
                }}
                className="mt-1 w-full text-sm font-bold text-slate-900 focus:outline-none cursor-pointer"
              />
            </div>

            <div
              className={cn(
                "rounded-xl border px-3.5 py-2.5 transition-colors",
                tripType === "ROUND_TRIP"
                  ? "border-slate-200 bg-white hover:border-blue-400"
                  : "border-dashed border-slate-200 bg-slate-50/70"
              )}
            >
              <label className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <Calendar className="h-3 w-3 text-orange-500" /> Return
              </label>
              {tripType === "ROUND_TRIP" ? (
                <input
                  type="date"
                  min={legs[0]?.departureDate ?? minToday}
                  value={legs[1]?.departureDate ?? defaultDate(10)}
                  onChange={(e) => updateLeg(1, { departureDate: e.target.value })}
                  className="mt-1 w-full text-sm font-bold text-slate-900 focus:outline-none cursor-pointer"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => handleTripTypeChange("ROUND_TRIP")}
                  className="mt-1.5 text-left text-xs font-semibold text-slate-400 hover:text-blue-600 cursor-pointer"
                >
                  + Add return trip for round-trip savings
                </button>
              )}
            </div>
          </div>

          {/* Travellers & Class */}
          <div className="lg:col-span-3">
            <Popover open={travellerOpen} onOpenChange={setTravellerOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="h-full w-full text-left rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 hover:border-blue-400 hover:bg-blue-50/30 cursor-pointer"
                >
                  <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <Users className="h-3 w-3 text-blue-600" /> Travellers & Class
                  </span>
                  <div className="mt-0.5 text-lg font-extrabold text-slate-900">
                    {totalTravellers} {totalTravellers === 1 ? "Traveller" : "Travellers"}
                  </div>
                  <div className="text-xs font-medium text-slate-500 truncate">
                    {CABIN_CLASS_LABELS[cabinClass]}
                  </div>
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-80 space-y-4" align="end">
                {[
                  {
                    label: "Adults",
                    sub: "12+ years",
                    value: adults,
                    min: 1,
                    max: MAX_PASSENGERS_PER_BOOKING - children,
                    onChange: (val: number) => {
                      setAdults(val);
                      if (infants > val) setInfants(val);
                    },
                  },
                  {
                    label: "Children",
                    sub: "2–12 years",
                    value: children,
                    min: 0,
                    max: MAX_PASSENGERS_PER_BOOKING - adults,
                    onChange: setChildren,
                  },
                  {
                    label: "Infants",
                    sub: "Under 2 years (on lap)",
                    value: infants,
                    min: 0,
                    max: adults,
                    onChange: setInfants,
                  },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{row.label}</div>
                      <div className="text-xs text-slate-500">{row.sub}</div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={row.value <= row.min}
                        onClick={() => row.onChange(row.value - 1)}
                        className="h-8 w-8 rounded-lg border border-slate-200 font-bold disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-5 text-center text-sm font-bold tabular-nums">{row.value}</span>
                      <button
                        type="button"
                        disabled={row.value >= row.max}
                        onClick={() => row.onChange(row.value + 1)}
                        className="h-8 w-8 rounded-lg border border-slate-200 font-bold disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}

                <div className="border-t pt-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Cabin Class
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(CABIN_CLASS_LABELS) as CabinClass[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCabinClass(c)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                          cabinClass === c
                            ? "border-blue-600 bg-blue-50 text-blue-700"
                            : "border-slate-200 text-slate-700 hover:bg-slate-50"
                        )}
                      >
                        {CABIN_CLASS_LABELS[c]}
                      </button>
                    ))}
                  </div>
                </div>

                <Button size="sm" className="w-full" onClick={() => setTravellerOpen(false)}>
                  Apply
                </Button>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {legs.map((leg, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center bg-slate-50/70 p-3 rounded-xl border border-slate-200/80">
              <div className="sm:col-span-4">
                <AirportAutocomplete
                  label={`Flight ${idx + 1} From`}
                  value={leg.origin}
                  excludeIata={leg.destination}
                  compact
                  onChange={(code) => updateLeg(idx, { origin: code })}
                />
              </div>
              <div className="sm:col-span-4">
                <AirportAutocomplete
                  label={`Flight ${idx + 1} To`}
                  value={leg.destination}
                  excludeIata={leg.origin}
                  compact
                  onChange={(code) => updateLeg(idx, { destination: code })}
                />
              </div>
              <div className="sm:col-span-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Date
                </label>
                <input
                  type="date"
                  min={idx > 0 ? legs[idx - 1]?.departureDate ?? minToday : minToday}
                  value={leg.departureDate}
                  onChange={(e) => updateLeg(idx, { departureDate: e.target.value })}
                  className="mt-0.5 w-full text-sm font-bold text-slate-900 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                {legs.length > 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove leg"
                    onClick={() => setLegs((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                )}
              </div>
            </div>
          ))}
          {legs.length < MAX_MULTI_CITY_LEGS && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const last = legs[legs.length - 1]!;
                setLegs((prev) => [
                  ...prev,
                  {
                    origin: last.destination,
                    destination: last.origin === "DEL" ? "BLR" : "DEL",
                    departureDate: last.departureDate,
                  },
                ]);
              }}
            >
              <Plus className="h-4 w-4" /> Add Another City
            </Button>
          )}
        </div>
      )}

      {/* Special Fare Bar + Search CTA */}
      <div className="mt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 mr-1">
            Fare Type:
          </span>
          {(
            [
              { id: "REGULAR", label: "Regular" },
              { id: "STUDENT", label: "Student" },
              { id: "ARMED", label: "Armed Forces" },
              { id: "SENIOR", label: "Senior Citizen" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSpecialFare(f.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition-all cursor-pointer",
                specialFare === f.id
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <Button
          type="button"
          variant="accent"
          size="lg"
          onClick={handleSearch}
          className="w-full sm:w-auto px-8 rounded-xl shadow-lg shadow-blue-600/25"
        >
          <Search className="h-4 w-4" />
          Search Flights
        </Button>
      </div>
    </div>
  );
}

