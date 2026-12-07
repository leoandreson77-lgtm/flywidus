"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  Clock,
  Luggage,
  Plane,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, formatCurrency, formatDuration } from "@/lib/utils";
import type { CanonicalFlightOffer } from "@/types/flight";

interface FlightCardProps {
  offer: CanonicalFlightOffer;
  badgeTag?: "CHEAPEST" | "FASTEST" | "RECOMMENDED";
  selectingOfferId: string | null;
  onSelect: (offer: CanonicalFlightOffer, fareFamilyId: string) => void;
}

export function FlightCard({ offer, badgeTag, selectingOfferId, onSelect }: FlightCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [selectedFamilyId, setSelectedFamilyId] = useState(offer.fareFamilies[0]?.id ?? "saver");

  const activeFamily =
    offer.fareFamilies.find((f) => f.id === selectedFamilyId) ?? offer.fareFamilies[0];
  const displayPrice = offer.fareBreakdown.totalAmount + (activeFamily?.priceDelta ?? 0);
  const isSelecting = selectingOfferId === offer.offerId;

  const firstLeg = offer.legs[0];
  const primarySeg = firstLeg?.segments[0];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs transition-all hover:border-blue-300 hover:shadow-md overflow-hidden">
      {/* Top Highlight Tag Bar */}
      {(badgeTag || (offer.seatsRemaining && offer.seatsRemaining <= 4)) && (
        <div className="flex items-center justify-between bg-slate-50/80 px-5 py-1.5 border-b border-slate-100 text-xs">
          <div className="flex items-center gap-2">
            {badgeTag === "CHEAPEST" && <Badge variant="success">Cheapest Fare</Badge>}
            {badgeTag === "FASTEST" && <Badge variant="default">Fastest Route</Badge>}
            {badgeTag === "RECOMMENDED" && (
              <Badge variant="warning">
                <Sparkles className="h-3 w-3 mr-1" /> Best Value
              </Badge>
            )}
          </div>
          {offer.seatsRemaining && offer.seatsRemaining <= 4 && (
            <span className="font-bold text-orange-600">
              Only {offer.seatsRemaining} seats left at this fare
            </span>
          )}
        </div>
      )}

      {/* Main Card Content */}
      <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex-1 space-y-4">
          {offer.legs.map((leg, lIdx) => {
            const dep = parseISO(leg.departureAt);
            const arr = parseISO(leg.arrivalAt);
            const dayDiff =
              Number(format(arr, "yyyyMMdd")) - Number(format(dep, "yyyyMMdd"));
            const layoverSeg = leg.segments.find((s) => s.layoverMinutesAfter);

            return (
              <div
                key={lIdx}
                className={cn(
                  "grid grid-cols-1 sm:grid-cols-12 items-center gap-3",
                  lIdx > 0 && "pt-4 border-t border-dashed border-slate-200"
                )}
              >
                {/* Airline Info */}
                <div className="sm:col-span-4 flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                    {offer.validatingAirlineLogoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={offer.validatingAirlineLogoUrl}
                        alt={offer.validatingAirlineName}
                        className="h-7 w-7 object-contain"
                      />
                    ) : (
                      <Plane className="h-5 w-5 text-blue-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      {leg.segments[0]?.airlineName ?? offer.validatingAirlineName}
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      {leg.segments.map((s) => s.flightNumber).join(" · ")}
                    </div>
                  </div>
                </div>

                {/* Departure -> Timeline -> Arrival */}
                <div className="sm:col-span-8 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                      {format(dep, "HH:mm")}
                    </div>
                    <div className="font-mono text-xs font-bold text-slate-600">
                      {leg.originIata}
                    </div>
                  </div>

                  <div className="flex-1 flex flex-col items-center px-2">
                    <span className="text-xs font-semibold text-slate-500">
                      {formatDuration(leg.totalDurationMinutes)}
                    </span>
                    <div className="relative my-1.5 h-[2px] w-full bg-slate-200">
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-slate-400" />
                      {leg.stops > 0 && (
                        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full border-2 border-orange-500 bg-white" />
                      )}
                      <div className="absolute right-0 top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-blue-600" />
                    </div>
                    <span
                      className={cn(
                        "text-[11px] font-bold",
                        leg.stops === 0 ? "text-emerald-600" : "text-orange-600"
                      )}
                    >
                      {leg.stops === 0
                        ? "Non-stop"
                        : `${leg.stops} Stop${leg.stops > 1 ? "s" : ""}${
                            layoverSeg ? ` via ${layoverSeg.destinationIata}` : ""
                          }`}
                    </span>
                  </div>

                  <div className="text-right">
                    <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                      {format(arr, "HH:mm")}
                      {dayDiff > 0 && (
                        <sup className="ml-0.5 text-[10px] font-bold text-orange-600">
                          +{dayDiff}d
                        </sup>
                      )}
                    </div>
                    <div className="font-mono text-xs font-bold text-slate-600">
                      {leg.destinationIata}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Baggage & Refund Pills */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 font-medium">
              <Luggage className="h-3.5 w-3.5 text-blue-600" />
              Check-in: {activeFamily?.baggageCheckIn ?? primarySeg?.baggageCheckIn ?? "15 kg"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 font-medium">
              <Briefcase className="h-3.5 w-3.5 text-slate-600" />
              Cabin: {activeFamily?.baggageCabin ?? primarySeg?.baggageCabin ?? "7 kg"}
            </span>
            <Badge variant={activeFamily?.refundable ?? offer.isRefundable ? "success" : "outline"}>
              {activeFamily?.refundable ?? offer.isRefundable ? "Refundable" : "Non-Refundable"}
            </Badge>
          </div>
        </div>

        {/* Right Price & CTA Box */}
        <div className="lg:w-56 lg:border-l lg:border-slate-100 lg:pl-5 flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3">
          <div className="text-left lg:text-right">
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatCurrency(displayPrice, offer.fareBreakdown.currency)}
            </div>
            <div className="text-[11px] text-slate-500">
              Total incl. taxes & convenience fee
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <Button
              type="button"
              variant="accent"
              disabled={isSelecting}
              onClick={() => onSelect(offer, selectedFamilyId)}
              className="min-w-[140px]"
            >
              {isSelecting ? "Verifying Fare..." : "Select Flight"}
            </Button>
            <button
              type="button"
              onClick={() => setExpanded((p) => !p)}
              className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline cursor-pointer"
            >
              {expanded ? (
                <>
                  Hide Details <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Flight Details & Fares <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Details Drawer */}
      {expanded && (
        <div className="border-t border-slate-200 bg-slate-50/70 p-5 space-y-4">
          {/* Fare Families Selector */}
          {offer.fareFamilies.length > 1 && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Choose Fare Option
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {offer.fareFamilies.map((fam) => {
                  const famTotal = offer.fareBreakdown.totalAmount + fam.priceDelta;
                  const active = fam.id === selectedFamilyId;
                  return (
                    <button
                      key={fam.id}
                      type="button"
                      onClick={() => setSelectedFamilyId(fam.id)}
                      className={cn(
                        "rounded-xl border p-3.5 text-left transition-all cursor-pointer bg-white",
                        active ? "border-blue-600 ring-2 ring-blue-600/20" : "border-slate-200 hover:border-slate-300"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-sm text-slate-900">{fam.name}</span>
                        <span className="font-extrabold text-sm text-blue-700 tabular-nums">
                          {formatCurrency(famTotal, offer.fareBreakdown.currency)}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1 text-xs text-slate-600">
                        <span>Check-in: {fam.baggageCheckIn}</span>
                        <span>Cabin: {fam.baggageCabin}</span>
                        <span>{fam.refundable ? "Free/Low Cancel Fee" : "Standard Rules"}</span>
                        <span>{fam.mealIncluded ? "Meal Included" : "Paid Meals"}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <Tabs defaultValue="itinerary">
            <TabsList>
              <TabsTrigger value="itinerary">Flight Itinerary</TabsTrigger>
              <TabsTrigger value="breakdown">Fare Breakdown</TabsTrigger>
              <TabsTrigger value="rules">Fare Rules</TabsTrigger>
            </TabsList>

            <TabsContent value="itinerary" className="space-y-3">
              {offer.legs.map((leg, lIdx) => (
                <div key={lIdx} className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
                  {leg.segments.map((seg, sIdx) => (
                    <div key={sIdx} className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-bold text-slate-800">
                          {seg.airlineName} ({seg.flightNumber}) · {seg.aircraft ?? "Jet"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" /> {formatDuration(seg.durationMinutes)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <div>
                          <div className="font-bold text-slate-900">
                            {format(parseISO(seg.departureAt), "HH:mm, dd MMM")} — {seg.originIata}
                          </div>
                          <div className="text-xs text-slate-500">
                            {seg.originCity ?? seg.originIata}
                            {seg.originTerminal ? ` · Terminal ${seg.originTerminal}` : ""}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-slate-900">
                            {format(parseISO(seg.arrivalAt), "HH:mm, dd MMM")} — {seg.destinationIata}
                          </div>
                          <div className="text-xs text-slate-500">
                            {seg.destinationCity ?? seg.destinationIata}
                            {seg.destTerminal ? ` · Terminal ${seg.destTerminal}` : ""}
                          </div>
                        </div>
                      </div>

                      {seg.layoverMinutesAfter && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-800">
                          Layover at {seg.destinationCity ?? seg.destinationIata} ({seg.destinationIata}):{" "}
                          {formatDuration(seg.layoverMinutesAfter)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </TabsContent>

            <TabsContent value="breakdown">
              <div className="rounded-xl bg-white border border-slate-200 p-4 text-sm space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">Base Fare</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(offer.fareBreakdown.baseFare, offer.fareBreakdown.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Taxes & Carrier Surcharges</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(
                      offer.fareBreakdown.supplierTaxes + offer.fareBreakdown.markupAmount,
                      offer.fareBreakdown.currency
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Convenience Fee + GST (18%)</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(
                      offer.fareBreakdown.convenienceFee + offer.fareBreakdown.gstOnConvenienceFee,
                      offer.fareBreakdown.currency
                    )}
                  </span>
                </div>
                {(activeFamily?.priceDelta ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Fare Family Upgrade ({activeFamily?.name})</span>
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(activeFamily!.priceDelta, offer.fareBreakdown.currency)}
                    </span>
                  </div>
                )}
                <div className="border-t pt-2 flex justify-between font-extrabold text-slate-900">
                  <span>Total Payable</span>
                  <span className="tabular-nums">
                    {formatCurrency(displayPrice, offer.fareBreakdown.currency)}
                  </span>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="rules">
              <div className="rounded-xl bg-white border border-slate-200 p-4 text-sm space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                  Fare Policy Summary
                </div>
                <p className="text-slate-600">{offer.fareRules.summaryText}</p>
                {offer.fareRules.noShowPolicy && (
                  <p className="text-xs text-slate-500">No-Show Policy: {offer.fareRules.noShowPolicy}</p>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      )}
    </div>
  );
}

