"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, SlidersHorizontal, ArrowDownUp, Edit3, RefreshCw } from "lucide-react";
import { FlightSearchWidget } from "@/features/search/flight-search-widget";
import { FlightFilters, type FlightFilterState, type TimeBucket } from "@/features/results/flight-filters";
import { FlightCard } from "@/features/results/flight-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useBookingStore } from "@/hooks/use-booking-store";
import { cn, formatCurrency, formatDuration } from "@/lib/utils";
import type { CanonicalFlightOffer, CanonicalPricedOffer, CanonicalSearchRequest } from "@/types/flight";

type SortMode = "CHEAPEST" | "FASTEST" | "BEST";

function getTimeBucket(isoDate: string): TimeBucket {
  const hour = new Date(isoDate).getUTCHours();
  if (hour < 6) return "EARLY";
  if (hour < 12) return "MORNING";
  if (hour < 18) return "AFTERNOON";
  return "NIGHT";
}

interface FlightResultsClientProps {
  criteria: CanonicalSearchRequest;
}

export function FlightResultsClient({ criteria }: FlightResultsClientProps) {
  const router = useRouter();
  const setSelectedOffer = useBookingStore((s) => s.setSelectedOffer);

  const [offers, setOffers] = useState<CanonicalFlightOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modifyOpen, setModifyOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>("CHEAPEST");
  const [selectingOfferId, setSelectingOfferId] = useState<string | null>(null);
  const [priceChangedModal, setPriceChangedModal] = useState<{
    offer: CanonicalPricedOffer;
    familyId: string;
    oldTotal: number;
  } | null>(null);

  const [filters, setFilters] = useState<FlightFilterState>({
    stops: [],
    airlines: [],
    maxPrice: 1_000_000,
    maxDuration: 10_000,
    depBuckets: [],
    arrBuckets: [],
    refundableOnly: false,
  });

  const criteriaKey = JSON.stringify(criteria);

  async function fetchSearchOffers(signal?: AbortSignal) {
    const res = await fetch("/api/v1/flights/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: criteriaKey,
      signal,
    });
    const json = (await res.json()) as {
      success: boolean;
      data?: { offers: CanonicalFlightOffer[]; meta?: { partialErrors?: string[] } };
      error?: { message: string };
    };
    if (!res.ok || !json.success || !json.data) {
      throw new Error(json.error?.message ?? "Unable to search flights");
    }
    if (json.data.offers.length === 0 && json.data.meta?.partialErrors?.length) {
      setError(json.data.meta.partialErrors[0] ?? null);
    }
    return json.data.offers;
  }

  function applyFetchedOffers(fetched: CanonicalFlightOffer[]) {
    setOffers(fetched);
    const maxP = fetched.length
      ? Math.max(...fetched.map((o) => o.fareBreakdown.totalAmount))
      : 50_000;
    const maxD = fetched.length
      ? Math.max(...fetched.map((o) => o.totalDurationMinutes))
      : 1440;

    setFilters({
      stops: [],
      airlines: [],
      maxPrice: maxP,
      maxDuration: maxD,
      depBuckets: [],
      arrBuckets: [],
      refundableOnly: false,
    });
  }

  async function runSearch() {
    setLoading(true);
    setError(null);
    try {
      const fetched = await fetchSearchOffers();
      applyFetchedOffers(fetched);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load flights");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/flights/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: criteriaKey,
      signal: controller.signal,
    })
      .then((res) =>
        res.json().then(
          (json: {
            success: boolean;
            data?: { offers: CanonicalFlightOffer[]; meta?: { partialErrors?: string[] } };
            error?: { message: string };
          }) => ({
            ok: res.ok,
            json,
          })
        )
      )
      .then(({ ok, json }) => {
        if (!ok || !json.success || !json.data) {
          throw new Error(json.error?.message ?? "Unable to search flights");
        }
        applyFetchedOffers(json.data.offers);
        if (json.data.offers.length === 0 && json.data.meta?.partialErrors?.length) {
          setError(json.data.meta.partialErrors[0] ?? null);
        } else {
          setError(null);
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load flights");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [criteriaKey]);

  const priceBounds = useMemo<[number, number]>(() => {
    if (offers.length === 0) return [0, 50_000];
    const prices = offers.map((o) => o.fareBreakdown.totalAmount);
    return [Math.floor(Math.min(...prices)), Math.ceil(Math.max(...prices))];
  }, [offers]);

  const durationBounds = useMemo<[number, number]>(() => {
    if (offers.length === 0) return [60, 1440];
    const durs = offers.map((o) => o.totalDurationMinutes);
    return [Math.min(...durs), Math.max(...durs)];
  }, [offers]);

  const airlineStats = useMemo(() => {
    const map = new Map<string, { code: string; name: string; minPrice: number; count: number }>();
    for (const o of offers) {
      const curr = map.get(o.validatingAirlineCode);
      if (!curr) {
        map.set(o.validatingAirlineCode, {
          code: o.validatingAirlineCode,
          name: o.validatingAirlineName,
          minPrice: o.fareBreakdown.totalAmount,
          count: 1,
        });
      } else {
        curr.count += 1;
        curr.minPrice = Math.min(curr.minPrice, o.fareBreakdown.totalAmount);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.minPrice - b.minPrice);
  }, [offers]);

  const filteredOffers = useMemo(() => {
    return offers
      .filter((offer) => {
        if (filters.stops.length > 0) {
          const stopBucket = offer.maxStops >= 2 ? 2 : offer.maxStops;
          if (!filters.stops.includes(stopBucket)) return false;
        }
        if (filters.airlines.length > 0 && !filters.airlines.includes(offer.validatingAirlineCode)) {
          return false;
        }
        if (offer.fareBreakdown.totalAmount > filters.maxPrice) return false;
        if (offer.totalDurationMinutes > filters.maxDuration) return false;
        if (filters.refundableOnly && !offer.isRefundable) return false;
        if (filters.depBuckets.length > 0) {
          const depB = getTimeBucket(offer.legs[0]!.departureAt);
          if (!filters.depBuckets.includes(depB)) return false;
        }
        if (filters.arrBuckets.length > 0) {
          const arrB = getTimeBucket(offer.legs[0]!.arrivalAt);
          if (!filters.arrBuckets.includes(arrB)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "CHEAPEST") return a.fareBreakdown.totalAmount - b.fareBreakdown.totalAmount;
        if (sortBy === "FASTEST") return a.totalDurationMinutes - b.totalDurationMinutes;
        return (a.valueScore ?? 99) - (b.valueScore ?? 99);
      });
  }, [offers, filters, sortBy]);

  const cheapestOffer = useMemo(
    () =>
      offers.length
        ? offers.reduce((min, o) => (o.fareBreakdown.totalAmount < min.fareBreakdown.totalAmount ? o : min))
        : null,
    [offers]
  );

  const fastestOffer = useMemo(
    () =>
      offers.length
        ? offers.reduce((min, o) => (o.totalDurationMinutes < min.totalDurationMinutes ? o : min))
        : null,
    [offers]
  );

  const bestOffer = useMemo(
    () =>
      offers.length
        ? offers.reduce((min, o) => ((o.valueScore ?? 99) < (min.valueScore ?? 99) ? o : min))
        : null,
    [offers]
  );

  async function handleSelectFlight(offer: CanonicalFlightOffer, familyId: string) {
    setSelectingOfferId(offer.offerId);
    try {
      const res = await fetch(`/api/v1/flights/offers/${encodeURIComponent(offer.offerId)}/price`, {
        method: "POST",
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: { offer: CanonicalPricedOffer };
        error?: { message: string };
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message ?? "Fare verification failed");
      }

      const priced = json.data.offer;
      if (priced.priceChanged && priced.previousTotal) {
        setPriceChangedModal({
          offer: priced,
          familyId,
          oldTotal: priced.previousTotal,
        });
        return;
      }

      setSelectedOffer(priced, familyId);
      router.push(`/book/${encodeURIComponent(priced.offerId)}?family=${encodeURIComponent(familyId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not lock selected offer");
    } finally {
      setSelectingOfferId(null);
    }
  }

  function resetFilters() {
    setFilters({
      stops: [],
      airlines: [],
      maxPrice: priceBounds[1],
      maxDuration: durationBounds[1],
      depBuckets: [],
      arrBuckets: [],
      refundableOnly: false,
    });
  }

  const totalPax = criteria.passengers.adults + criteria.passengers.children + criteria.passengers.infants;
  const displayCurrency = offers[0]?.fareBreakdown.currency ?? criteria.currency;

  return (
    <div className="space-y-6">
      {/* Sticky Search Summary Bar */}
      <div className="bg-[#071327] text-white py-4 px-4 sm:px-6 lg:px-8 border-b border-white/10">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-lg sm:text-xl font-extrabold flex flex-wrap items-center gap-2">
              {criteria.legs.map((leg, i) => (
                <span key={i}>
                  {i > 0 && <span className="mx-1.5 text-slate-400">·</span>}
                  {leg.origin} → {leg.destination}
                </span>
              ))}
            </div>
            <div className="text-xs text-blue-200 mt-0.5">
              {criteria.legs.map((l) => l.departureDate).join(" / ")} · {totalPax} Traveller
              {totalPax > 1 ? "s" : ""} · {criteria.cabinClass.replace("_", " ")}
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setModifyOpen((p) => !p)}
          >
            <Edit3 className="h-3.5 w-3.5" />
            {modifyOpen ? "Close Search" : "Modify Search"}
          </Button>
        </div>

        {modifyOpen && (
          <div className="mx-auto max-w-7xl mt-4">
            <FlightSearchWidget
              compact
              initialTripType={criteria.tripType}
              initialLegs={criteria.legs}
              initialAdults={criteria.passengers.adults}
              initialChildren={criteria.passengers.children}
              initialInfants={criteria.passengers.infants}
              initialCabin={criteria.cabinClass}
              initialDirectOnly={criteria.directOnly}
              onSearchSubmit={() => setModifyOpen(false)}
            />
          </div>
        )}
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Desktop Sidebar Filters */}
          <div className="hidden lg:block lg:col-span-3 sticky top-20">
            <FlightFilters
              filters={filters}
              onChange={setFilters}
              onReset={resetFilters}
              priceBounds={priceBounds}
              durationBounds={durationBounds}
              airlineStats={airlineStats}
              currency={displayCurrency}
            />
          </div>

          {/* Mobile Filter Trigger */}
          <div className="lg:hidden flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMobileFilterOpen((p) => !p)}
            >
              <SlidersHorizontal className="h-4 w-4" /> Filters
            </Button>
            <span className="text-xs font-semibold text-slate-500">
              {filteredOffers.length} of {offers.length} flights
            </span>
          </div>

          {mobileFilterOpen && (
            <div className="lg:hidden">
              <FlightFilters
                filters={filters}
                onChange={setFilters}
                onReset={resetFilters}
                priceBounds={priceBounds}
                durationBounds={durationBounds}
                airlineStats={airlineStats}
                currency={displayCurrency}
              />
            </div>
          )}

          {/* Results Column */}
          <div className="lg:col-span-9 space-y-4">
            {/* Cheapest / Fastest / Best Value Tabs */}
            <div className="grid grid-cols-3 gap-3">
              {[
                {
                  id: "CHEAPEST" as SortMode,
                  title: "Cheapest",
                  sub: cheapestOffer
                    ? formatCurrency(cheapestOffer.fareBreakdown.totalAmount, displayCurrency)
                    : "--",
                },
                {
                  id: "FASTEST" as SortMode,
                  title: "Fastest",
                  sub: fastestOffer ? formatDuration(fastestOffer.totalDurationMinutes) : "--",
                },
                {
                  id: "BEST" as SortMode,
                  title: "Best Value",
                  sub: bestOffer
                    ? `${formatCurrency(bestOffer.fareBreakdown.totalAmount, displayCurrency)} · ${formatDuration(bestOffer.totalDurationMinutes)}`
                    : "--",
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSortBy(tab.id)}
                  className={cn(
                    "rounded-2xl border p-3.5 text-left transition-all cursor-pointer bg-white",
                    sortBy === tab.id
                      ? "border-blue-600 ring-2 ring-blue-600/20 shadow-sm"
                      : "border-slate-200 hover:border-slate-300"
                  )}
                >
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                    <span>{tab.title}</span>
                    <ArrowDownUp className="h-3.5 w-3.5 text-blue-600" />
                  </div>
                  <div className="mt-1 text-sm sm:text-base font-extrabold text-slate-900 tabular-nums truncate">
                    {tab.sub}
                  </div>
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 text-red-800 text-sm font-medium">
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                  {error}
                </div>
                <Button type="button" size="sm" variant="outline" onClick={runSearch}>
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </Button>
              </div>
            )}

            {loading ? (
              <div className="space-y-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-44 w-full rounded-2xl" />
                ))}
              </div>
            ) : filteredOffers.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
                <h3 className="text-lg font-extrabold text-slate-900">No flights match your filters</h3>
                <p className="text-sm text-slate-500">
                  Try clearing some stop, airline, or time filters to see available itineraries.
                </p>
                <Button type="button" onClick={resetFilters}>
                  Reset All Filters
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredOffers.map((offer) => {
                  let tag: "CHEAPEST" | "FASTEST" | "RECOMMENDED" | undefined;
                  if (cheapestOffer?.offerId === offer.offerId) tag = "CHEAPEST";
                  else if (fastestOffer?.offerId === offer.offerId) tag = "FASTEST";
                  else if (bestOffer?.offerId === offer.offerId) tag = "RECOMMENDED";

                  return (
                    <FlightCard
                      key={offer.offerId}
                      offer={offer}
                      badgeTag={tag}
                      selectingOfferId={selectingOfferId}
                      onSelect={handleSelectFlight}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fare Changed Confirmation Dialog */}
      <Dialog
        open={Boolean(priceChangedModal)}
        onOpenChange={(open) => {
          if (!open) setPriceChangedModal(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Live Airline Fare Updated</DialogTitle>
          </DialogHeader>
          {priceChangedModal && (
            <div className="space-y-4 text-sm">
              <p className="text-slate-600">
                The airline updated availability while confirming live inventory. Please review the
                revised total before continuing:
              </p>
              <div className="rounded-xl bg-slate-50 p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500">Previous Fare</div>
                  <div className="font-bold line-through text-slate-400">
                    {formatCurrency(
                      priceChangedModal.oldTotal,
                      priceChangedModal.offer.fareBreakdown.currency
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Updated Verified Fare</div>
                  <div className="text-xl font-extrabold text-blue-700">
                    {formatCurrency(
                      priceChangedModal.offer.fareBreakdown.totalAmount,
                      priceChangedModal.offer.fareBreakdown.currency
                    )}
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setPriceChangedModal(null)}>
                  Pick Another Flight
                </Button>
                <Button
                  variant="accent"
                  onClick={() => {
                    const modal = priceChangedModal;
                    setPriceChangedModal(null);
                    setSelectedOffer(modal.offer, modal.familyId);
                    router.push(
                      `/book/${encodeURIComponent(modal.offer.offerId)}?family=${encodeURIComponent(modal.familyId)}`
                    );
                  }}
                >
                  Accept Updated Fare & Continue
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

