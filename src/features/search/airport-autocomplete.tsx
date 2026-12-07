"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, Plane } from "lucide-react";
import { SEED_AIRPORTS } from "@/config/reference-data";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CanonicalAirport } from "@/types/flight";

interface AirportAutocompleteProps {
  label: string;
  value: string;
  onChange: (iataCode: string) => void;
  excludeIata?: string;
  compact?: boolean;
}

export function AirportAutocomplete({
  label,
  value,
  onChange,
  excludeIata,
  compact = false,
}: AirportAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [airports, setAirports] = useState<CanonicalAirport[]>(
    SEED_AIRPORTS.filter((a) => a.isPopular).slice(0, 10)
  );
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = SEED_AIRPORTS.find((a) => a.iataCode === value) ?? airports.find((a) => a.iataCode === value);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/v1/airports/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const json = (await res.json()) as { data?: { airports: CanonicalAirport[] } };
          if (json.data?.airports) {
            setAirports(json.data.airports);
          }
        }
      } catch {
        // Ignore abort errors
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setQuery("");
          setTimeout(() => inputRef.current?.focus(), 30);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "w-full text-left rounded-xl border border-slate-200 bg-white px-3.5 transition-all hover:border-blue-400 hover:bg-blue-50/30 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer",
            compact ? "py-2" : "py-2.5"
          )}
        >
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {label}
          </span>
          <div className="mt-0.5 flex items-baseline gap-1.5 truncate">
            <span className="text-lg font-extrabold text-slate-900">
              {selected?.city ?? value}
            </span>
            <span className="font-mono text-xs font-bold text-blue-600">{value}</span>
          </div>
          <span className="block truncate text-xs text-slate-500">
            {selected ? `${selected.iataCode}, ${selected.name}` : "Select city or airport"}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[330px] p-2" align="start">
        <div className="p-1.5">
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type city or IATA code (e.g. DEL, Dubai)"
            className="h-9"
          />
        </div>
        <div className="mt-1 max-h-64 overflow-y-auto divide-y divide-slate-100">
          {loading ? (
            <div className="px-3 py-4 text-xs text-slate-500">Searching airports...</div>
          ) : (
            airports
              .filter((a) => a.iataCode !== excludeIata)
              .map((airport) => (
                <button
                  key={airport.iataCode}
                  type="button"
                  onClick={() => {
                    onChange(airport.iataCode);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-blue-50 rounded-lg transition-colors cursor-pointer",
                    airport.iataCode === value && "bg-blue-50"
                  )}
                >
                  <div className="min-w-0 flex items-start gap-2.5">
                    <div className="mt-0.5 rounded-md bg-slate-100 p-1.5 text-slate-600">
                      {airport.isPopular ? <Plane className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {airport.city}, {airport.countryName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{airport.name}</div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                    {airport.iataCode}
                  </span>
                </button>
              ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

