"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { format, parseISO } from "date-fns";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Luggage,
  MailCheck,
  PhoneCall,
  Plane,
  Send,
  ShieldCheck,
  Tag,
  UserPlus,
  Utensils,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useBookingStore } from "@/hooks/use-booking-store";
import { calculateDefaultPromoDiscount, isInternationalRoute } from "@/lib/promo";
import { cn, convertFromInr, formatCurrency, formatDuration } from "@/lib/utils";
import { normalizePhoneInput } from "@/lib/validators/booking";
import type { CanonicalPricedOffer } from "@/types/flight";

interface PassengerFormState {
  paxType: "ADULT" | "CHILD" | "INFANT";
  title: "MR" | "MRS" | "MS" | "MSTR" | "MISS";
  firstName: string;
  lastName: string;
  gender: "M" | "F" | "O";
  dateOfBirth: string;
  nationality: string;
  passportNumber: string;
  passportExpiry: string;
  baggageCode: string;
  mealCode: string;
  seatNumber: string;
}

interface SubmittedLeadState {
  leadRef: string;
  status: string;
  routeSummary: string;
  totalAmount: number;
  currency: string;
  passengersCount: number;
  fareVerified: boolean;
}

interface BookingCheckoutClientProps {
  offerId: string;
  fareFamilyId: string;
}

export function BookingCheckoutClient({ offerId, fareFamilyId }: BookingCheckoutClientProps) {
  const { data: session } = useSession();
  const storedOffer = useBookingStore((s) => s.selectedOffer);
  const setSelectedOffer = useBookingStore((s) => s.setSelectedOffer);

  const [offer, setOffer] = useState<CanonicalPricedOffer | null>(
    storedOffer?.offerId === offerId ? storedOffer : null
  );
  const [loadingOffer, setLoadingOffer] = useState(!offer);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Form states
  const [contactEmail, setContactEmail] = useState(session?.user?.email ?? "");
  const [contactPhone, setContactPhone] = useState("+91");
  const [wantGst, setWantGst] = useState(false);
  const [gstin, setGstin] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [specialRequests, setSpecialRequests] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const buildDefaultPassengers = (counts?: {
    adults: number;
    children: number;
    infants: number;
  }): PassengerFormState[] => {
    const adults = Math.max(1, counts?.adults ?? 1);
    const children = Math.max(0, counts?.children ?? 0);
    const infants = Math.max(0, counts?.infants ?? 0);
    const year = new Date().getFullYear();
    const blank = (
      paxType: "ADULT" | "CHILD" | "INFANT",
      title: "MR" | "MRS" | "MS" | "MSTR" | "MISS",
      gender: "M" | "F",
      dateOfBirth: string
    ): PassengerFormState => ({
      paxType,
      title,
      firstName: "",
      lastName: "",
      gender,
      dateOfBirth,
      nationality: "IN",
      passportNumber: "",
      passportExpiry: "",
      baggageCode: "",
      mealCode: "",
      seatNumber: "",
    });
    const list: PassengerFormState[] = [];
    for (let i = 0; i < adults; i++) {
      list.push(blank("ADULT", "MR", "M", `${year - 32}-05-15`));
    }
    for (let i = 0; i < children; i++) {
      list.push(blank("CHILD", "MSTR", "M", `${year - 8}-05-15`));
    }
    for (let i = 0; i < infants; i++) {
      list.push(blank("INFANT", "MISS", "F", `${year - 1}-05-15`));
    }
    return list;
  };

  const [passengers, setPassengers] = useState<PassengerFormState[]>(() => buildDefaultPassengers());
  const [syncedOfferKey, setSyncedOfferKey] = useState<string | null>(null);

  const counts = offer?.passengerCounts;
  const targetCountsKey = counts
    ? `${offer.offerId}:${counts.adults}:${counts.children}:${counts.infants}`
    : null;
  if (counts && targetCountsKey && targetCountsKey !== syncedOfferKey) {
    setSyncedOfferKey(targetCountsKey);
    const expectedTotal = counts.adults + counts.children + counts.infants;
    if (expectedTotal >= 1) {
      const curAdults = passengers.filter((p) => p.paxType === "ADULT").length;
      const curChildren = passengers.filter((p) => p.paxType === "CHILD").length;
      const curInfants = passengers.filter((p) => p.paxType === "INFANT").length;
      if (
        curAdults !== counts.adults ||
        curChildren !== counts.children ||
        curInfants !== counts.infants
      ) {
        setPassengers(buildDefaultPassengers(counts));
      }
    }
  }

  const [submittedLead, setSubmittedLead] = useState<SubmittedLeadState | null>(null);

  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  // Always re-verify live offer on mount if not freshly hydrated
  useEffect(() => {
    if (offer) return;
    let cancelled = false;
    fetch(`/api/v1/flights/offers/${encodeURIComponent(offerId)}/price`, {
      method: "POST",
    })
      .then((res) =>
        res
          .json()
          .then(
            (json: {
              success: boolean;
              data?: { offer: CanonicalPricedOffer };
              error?: { message: string };
            }) => ({
              ok: res.ok,
              json,
            })
          )
      )
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (!ok || !json.success || !json.data) {
          throw new Error(json.error?.message ?? "Flight offer expired or unavailable");
        }
        setOffer(json.data.offer);
        setSelectedOffer(json.data.offer, fareFamilyId);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load selected offer");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingOffer(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerId]);

  const effectiveEmail = contactEmail || session?.user?.email || "";

  const activeFamily = useMemo(() => {
    if (!offer) return null;
    return offer.fareFamilies.find((f) => f.id === fareFamilyId) ?? offer.fareFamilies[0] ?? null;
  }, [offer, fareFamilyId]);

  const seatFeeUnit = convertFromInr(350, offer?.fareBreakdown.currency ?? "INR");

  const ancillaryTotal = useMemo(() => {
    if (!offer?.availableAncillaries) return 0;
    return passengers.reduce((sum, p) => {
      const bagPrice =
        offer.availableAncillaries.find((a) => a.code === p.baggageCode)?.price ?? 0;
      const mealPrice = offer.availableAncillaries.find((a) => a.code === p.mealCode)?.price ?? 0;
      const seatFee = p.seatNumber ? seatFeeUnit : 0;
      return sum + bagPrice + mealPrice + seatFee;
    }, 0);
  }, [passengers, offer, seatFeeUnit]);

  const subtotalBeforeCoupon = useMemo(() => {
    if (!offer) return 0;
    return (
      offer.fareBreakdown.totalAmount + (activeFamily?.priceDelta ?? 0) + ancillaryTotal
    );
  }, [offer, activeFamily, ancillaryTotal]);

  const grandTotal = useMemo(() => {
    if (!offer) return 0;
    return Math.max(1, subtotalBeforeCoupon - (appliedCoupon?.discount ?? 0));
  }, [offer, subtotalBeforeCoupon, appliedCoupon]);

  const isInternational = useMemo(() => {
    if (!offer) return false;
    return isInternationalRoute(offer.legs);
  }, [offer]);

  const routeSummary = useMemo(() => {
    if (!offer) return "";
    return offer.legs.map((l) => `${l.originIata}→${l.destinationIata}`).join(" / ");
  }, [offer]);

  function updatePassenger(index: number, patch: Partial<PassengerFormState>) {
    setPassengers((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }

  function handlePreviewCoupon() {
    if (!offer) return;
    const result = calculateDefaultPromoDiscount({
      couponCode,
      subtotal: subtotalBeforeCoupon,
      currency: offer.fareBreakdown.currency,
      isInternational,
    });
    if (!result) return;
    if (result.discount <= 0) {
      setAppliedCoupon(null);
      setError(`Promo code "${result.code}" is not valid for this itinerary.`);
      return;
    }
    setAppliedCoupon(result);
    setError(null);
  }

  function validateStepTwo(): boolean {
    const email = effectiveEmail.trim();
    const normalizedPhone = normalizePhoneInput(contactPhone);
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Please enter a valid contact email address.");
      return false;
    }
    if (!/^\+?[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setError("Please enter a valid mobile / WhatsApp number (e.g. +919876543210).");
      return false;
    }
    for (let i = 0; i < passengers.length; i++) {
      const p = passengers[i]!;
      if (!p.firstName.trim() || !p.lastName.trim()) {
        setError(`Please enter full first and last name for Passenger ${i + 1}.`);
        return false;
      }
      if (!/^[a-zA-Z\s'-]+$/.test(p.firstName.trim()) || !/^[a-zA-Z\s'-]+$/.test(p.lastName.trim())) {
        setError(`Passenger ${i + 1} name may only contain letters, spaces, hyphens, or apostrophes.`);
        return false;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dateOfBirth)) {
        setError(`Please enter a valid date of birth for Passenger ${i + 1}.`);
        return false;
      }
      if (p.passportNumber.trim() && !/^[A-Z0-9]{6,15}$/.test(p.passportNumber.trim().toUpperCase())) {
        setError(`Passenger ${i + 1} passport number must be 6–15 letters/digits.`);
        return false;
      }
    }
    if (wantGst) {
      const cleanGstin = gstin.trim().toUpperCase();
      if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)) {
        setError("Please enter a valid 15-character GSTIN or uncheck GST.");
        return false;
      }
      if (companyName.trim().length < 2) {
        setError("Please enter the registered company name for GST.");
        return false;
      }
    }
    return true;
  }

  async function handleSubmitBookingLead() {
    if (!offer) return;
    setError(null);
    setSubmitting(true);

    try {
      const tripType =
        offer.legs.length === 2 && offer.legs[0]?.destinationIata === offer.legs[1]?.originIata
          ? "ROUND_TRIP"
          : offer.legs.length > 1
          ? "MULTI_CITY"
          : "ONE_WAY";

      const taxesAndFees =
        offer.fareBreakdown.supplierTaxes +
        offer.fareBreakdown.markupAmount +
        offer.fareBreakdown.convenienceFee +
        offer.fareBreakdown.gstOnConvenienceFee;

      const leadRes = await fetch("/api/v1/leads/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey,
          offerId: offer.offerId,
          fareFamilyId,
          contact: { email: effectiveEmail.trim(), phone: normalizePhoneInput(contactPhone) },
          gst: wantGst ? { gstin: gstin.trim().toUpperCase(), companyName: companyName.trim() } : null,
          couponCode: appliedCoupon && appliedCoupon.discount > 0 ? appliedCoupon.code : "",
          specialRequests: specialRequests.trim(),
          acceptedFareTerms: acceptedTerms,
          passengers: passengers.map((p) => {
            const bagPrice =
              offer.availableAncillaries.find((a) => a.code === p.baggageCode)?.price ?? 0;
            const mealPrice =
              offer.availableAncillaries.find((a) => a.code === p.mealCode)?.price ?? 0;
            const seatPrice = p.seatNumber ? seatFeeUnit : 0;
            return {
              paxType: p.paxType,
              title: p.title,
              firstName: p.firstName.trim(),
              lastName: p.lastName.trim(),
              gender: p.gender,
              dateOfBirth: p.dateOfBirth,
              nationality: p.nationality,
              passportNumber: p.passportNumber.trim() || undefined,
              passportExpiry: p.passportExpiry || undefined,
              ancillaries: {
                baggageCode: p.baggageCode || undefined,
                mealCode: p.mealCode || undefined,
                seatNumber: p.seatNumber || undefined,
                ancillaryTotal: bagPrice + mealPrice + seatPrice,
              },
            };
          }),
          offerFallback: {
            supplierCode: offer.supplierCode,
            routeSummary,
            tripType,
            cabinClass: offer.cabinClass,
            fareFamilyName: activeFamily?.name,
            fareFamilyDelta: activeFamily?.priceDelta ?? 0,
            isRefundable: offer.isRefundable,
            currency: offer.fareBreakdown.currency,
            baseFare: offer.fareBreakdown.baseFare,
            taxesAndFees,
            totalAmount: grandTotal,
            segments: offer.legs.flatMap((leg) =>
              leg.segments.map((seg) => ({
                airlineName: seg.airlineName,
                flightNumber: seg.flightNumber,
                originIata: seg.originIata,
                destinationIata: seg.destinationIata,
                departureAt: seg.departureAt,
                arrivalAt: seg.arrivalAt,
                baggageCheckIn: activeFamily?.baggageCheckIn ?? seg.baggageCheckIn,
                baggageCabin: activeFamily?.baggageCabin ?? seg.baggageCabin,
              }))
            ),
          },
        }),
      });

      const leadJson = (await leadRes.json()) as {
        success: boolean;
        data?: { lead: SubmittedLeadState };
        error?: { message?: string; details?: Record<string, string[] | undefined> };
      };
      if (!leadRes.ok || !leadJson.success || !leadJson.data) {
        const firstDetail = leadJson.error?.details
          ? Object.values(leadJson.error.details).flat().find(Boolean)
          : undefined;
        throw new Error(firstDetail ?? leadJson.error?.message ?? "Unable to submit booking request");
      }

      setSubmittedLead(leadJson.data.lead);
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking request failed. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingOffer) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 space-y-6">
        <div className="h-12 w-72 rounded-xl bg-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-96 rounded-2xl bg-slate-200 animate-pulse" />
          <div className="lg:col-span-4 h-72 rounded-2xl bg-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!offer) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4">
        <AlertCircle className="mx-auto h-12 w-12 text-red-500" />
        <h1 className="text-2xl font-extrabold text-slate-900">Offer No Longer Available</h1>
        <p className="text-sm text-slate-500">
          {error ?? "Flight fares update in real-time. Please run a fresh search to lock the latest fare."}
        </p>
        <Button asChild>
          <Link href="/">Back to Flight Search</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Stepper Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
        {[
          { num: 1, label: "Review Itinerary" },
          { num: 2, label: "Travellers & Add-ons" },
          { num: 3, label: "Confirm Request" },
          { num: 4, label: "Request Submitted" },
        ].map((item) => (
          <div key={item.num} className="flex items-center gap-2.5">
            <div
              className={cn(
                "h-7 w-7 rounded-full flex items-center justify-center text-xs font-extrabold",
                step === item.num
                  ? "bg-blue-600 text-white"
                  : step > item.num
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-500"
              )}
            >
              {step > item.num ? "✓" : item.num}
            </div>
            <span
              className={cn(
                "text-sm font-bold",
                step >= item.num ? "text-slate-900" : "text-slate-400"
              )}
            >
              {item.label}
            </span>
          </div>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {step === 4 && submittedLead ? (
        <div className="mx-auto max-w-3xl rounded-3xl border border-emerald-200 bg-white p-8 shadow-lg text-center space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <Badge variant="success">REQUEST RECEIVED</Badge>
          <h1 className="text-3xl font-extrabold text-slate-900">Booking Request Submitted!</h1>
          <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
            Our flight specialist has received your itinerary and traveller details. We will contact
            you shortly on <strong>{normalizePhoneInput(contactPhone)}</strong> or{" "}
            <strong>{effectiveEmail.trim()}</strong> to confirm seats and finalize your e-ticket.
          </p>

          {!submittedLead.fareVerified && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-medium text-amber-800 max-w-xl mx-auto">
              Live airline fare lock window ended during entry — our desk will re-confirm the latest
              fare with you before issuing.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-2xl bg-slate-50 p-5 text-left border border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Request Reference</div>
              <div className="font-mono text-lg font-extrabold text-slate-900">
                {submittedLead.leadRef}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Route & Travellers</div>
              <div className="text-base font-extrabold text-blue-700">
                {submittedLead.routeSummary} · {submittedLead.passengersCount} Pax
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Quoted Fare</div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(submittedLead.totalAmount, submittedLead.currency)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-3">
            <Button variant="cta" size="lg" asChild>
              <Link href="/">Search More Flights</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Main Column */}
          <div className="lg:col-span-8 space-y-6">
            {/* Step 1: Itinerary & Fare Rules */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Plane className="h-5 w-5 text-blue-600" />
                  Flight Itinerary ({activeFamily?.name ?? "Standard"})
                </h2>
                <Badge variant={offer.isRefundable ? "success" : "outline"}>
                  {offer.isRefundable ? "Refundable" : "Non-Refundable"}
                </Badge>
              </div>

              {offer.legs.map((leg, idx) => (
                <div key={idx} className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span>
                      {leg.originIata} → {leg.destinationIata}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {formatDuration(leg.totalDurationMinutes)} ·{" "}
                      {leg.stops === 0 ? "Non-stop" : `${leg.stops} Stop`}
                    </span>
                  </div>
                  {leg.segments.map((seg, sIdx) => (
                    <div
                      key={sIdx}
                      className="flex flex-wrap items-center justify-between gap-3 text-sm pt-2 border-t border-slate-200/70"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {seg.airlineName} ({seg.flightNumber})
                        </div>
                        <div className="text-xs text-slate-500">
                          {seg.originIata} {format(parseISO(seg.departureAt), "HH:mm, dd MMM")} →{" "}
                          {seg.destinationIata} {format(parseISO(seg.arrivalAt), "HH:mm, dd MMM")}
                        </div>
                      </div>
                      <div className="text-xs text-slate-600">
                        Check-in: <strong>{activeFamily?.baggageCheckIn ?? seg.baggageCheckIn}</strong>{" "}
                        · Cabin: <strong>{seg.baggageCabin}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              ))}

              <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3.5 text-xs text-blue-900">
                <strong>Fare Rules:</strong> {offer.fareRules.summaryText}
              </div>

              {step === 1 && (
                <div className="flex justify-end">
                  <Button variant="accent" onClick={() => setStep(2)}>
                    Continue to Passenger Details
                  </Button>
                </div>
              )}
            </div>

            {/* Step 2: Travellers, Contact & Ancillaries */}
            {step >= 2 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-blue-600" />
                    Passenger & Contact Details
                  </h2>
                  <span className="text-xs text-slate-500">Names must match Govt ID / Passport</span>
                </div>

                {passengers.map((pax, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 p-4 space-y-4">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
                      Passenger {idx + 1} ({pax.paxType})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <select
                        value={pax.title}
                        onChange={(e) =>
                          updatePassenger(idx, {
                            title: e.target.value as PassengerFormState["title"],
                          })
                        }
                        className="h-10 rounded-lg border border-input bg-white px-3 text-sm font-medium"
                      >
                        <option value="MR">Mr</option>
                        <option value="MRS">Mrs</option>
                        <option value="MS">Ms</option>
                        <option value="MSTR">Master</option>
                        <option value="MISS">Miss</option>
                      </select>
                      <Input
                        placeholder="First & Middle Name"
                        value={pax.firstName}
                        onChange={(e) => updatePassenger(idx, { firstName: e.target.value })}
                        required
                      />
                      <Input
                        placeholder="Last Name"
                        value={pax.lastName}
                        onChange={(e) => updatePassenger(idx, { lastName: e.target.value })}
                        required
                      />
                      <select
                        value={pax.gender}
                        onChange={(e) =>
                          updatePassenger(idx, {
                            gender: e.target.value as PassengerFormState["gender"],
                          })
                        }
                        className="h-10 rounded-lg border border-input bg-white px-3 text-sm font-medium"
                      >
                        <option value="M">Male</option>
                        <option value="F">Female</option>
                        <option value="O">Other</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-500">Date of Birth</label>
                        <Input
                          type="date"
                          value={pax.dateOfBirth}
                          onChange={(e) => updatePassenger(idx, { dateOfBirth: e.target.value })}
                        />
                      </div>
                      {isInternational && (
                        <>
                          <div>
                            <label className="text-xs font-semibold text-slate-500">
                              Passport Number
                            </label>
                            <Input
                              placeholder="e.g. Z1234567"
                              value={pax.passportNumber}
                              onChange={(e) =>
                                updatePassenger(idx, { passportNumber: e.target.value.toUpperCase() })
                              }
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-slate-500">
                              Passport Expiry
                            </label>
                            <Input
                              type="date"
                              value={pax.passportExpiry}
                              onChange={(e) =>
                                updatePassenger(idx, { passportExpiry: e.target.value })
                              }
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {/* Ancillaries Selection */}
                    {offer.availableAncillaries.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
                        <div>
                          <label className="flex items-center gap-1 text-xs font-semibold text-slate-600 mb-1">
                            <Luggage className="h-3.5 w-3.5 text-blue-600" /> Extra Baggage
                          </label>
                          <select
                            value={pax.baggageCode}
                            onChange={(e) => updatePassenger(idx, { baggageCode: e.target.value })}
                            className="h-9 w-full rounded-lg border border-input bg-white px-2.5 text-xs"
                          >
                            <option value="">Included Only</option>
                            {offer.availableAncillaries
                              .filter((a) => a.type === "BAGGAGE")
                              .map((a) => (
                                <option key={a.code} value={a.code}>
                                  {a.name} (+{formatCurrency(a.price, a.currency)})
                                </option>
                              ))}
                          </select>
                        </div>

                        <div>
                          <label className="flex items-center gap-1 text-xs font-semibold text-slate-600 mb-1">
                            <Utensils className="h-3.5 w-3.5 text-orange-500" /> In-Flight Meal
                          </label>
                          <select
                            value={pax.mealCode}
                            onChange={(e) => updatePassenger(idx, { mealCode: e.target.value })}
                            className="h-9 w-full rounded-lg border border-input bg-white px-2.5 text-xs"
                          >
                            <option value="">No Meal Pre-booked</option>
                            {offer.availableAncillaries
                              .filter((a) => a.type === "MEAL")
                              .map((a) => (
                                <option key={a.code} value={a.code}>
                                  {a.name} (+{formatCurrency(a.price, a.currency)})
                                </option>
                              ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-slate-600 mb-1 block">
                            Seat Preference
                          </label>
                          <select
                            value={pax.seatNumber}
                            onChange={(e) => updatePassenger(idx, { seatNumber: e.target.value })}
                            className="h-9 w-full rounded-lg border border-input bg-white px-2.5 text-xs"
                          >
                            <option value="">Auto-assign Free Seat</option>
                            <option value="12A">
                              12A (Window +{formatCurrency(seatFeeUnit, offer.fareBreakdown.currency)})
                            </option>
                            <option value="12F">
                              12F (Window +{formatCurrency(seatFeeUnit, offer.fareBreakdown.currency)})
                            </option>
                            <option value="14C">
                              14C (Aisle +{formatCurrency(seatFeeUnit, offer.fareBreakdown.currency)})
                            </option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {/* Contact Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="text-xs font-bold text-slate-700">Contact Email *</label>
                    <Input
                      type="email"
                      placeholder="you@example.com"
                      value={effectiveEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">
                      Mobile / WhatsApp Number *
                    </label>
                    <Input
                      placeholder="+919876543210"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {/* GST Optional */}
                <div className="space-y-3 pt-2 border-t">
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                    <Checkbox
                      checked={wantGst}
                      onCheckedChange={(c) => setWantGst(c === true)}
                    />
                    I have a GST number for business tax invoice (Optional)
                  </label>
                  {wantGst && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        placeholder="15-digit GSTIN (e.g. 27AABCU9603R1ZM)"
                        value={gstin}
                        onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      />
                      <Input
                        placeholder="Registered Company Name"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {step === 2 && (
                  <div className="flex justify-end">
                    <Button
                      variant="accent"
                      onClick={() => {
                        if (!validateStepTwo()) return;
                        setError(null);
                        setStep(3);
                      }}
                    >
                      Review & Submit Request
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Step 3: Booking Request Review & Submission (Lead-Only) */}
            {step === 3 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <MailCheck className="h-5 w-5 text-blue-600" />
                    Confirm Booking Request
                  </h2>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setError(null);
                      setStep(2);
                    }}
                  >
                    Edit Traveller Details
                  </Button>
                </div>

                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 flex items-start gap-3 text-sm text-emerald-950">
                  <PhoneCall className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">No online payment required now</div>
                    <p className="text-xs text-emerald-800 mt-0.5 leading-relaxed">
                      Submit your booking request to send your live flight itinerary and traveller
                      details directly to our travel desk. We will confirm seat availability and
                      contact you on <strong>{normalizePhoneInput(contactPhone)}</strong> or{" "}
                      <strong>{effectiveEmail.trim()}</strong> to finalize ticketing.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500">Selected Route</div>
                    <div className="font-bold text-slate-900 mt-0.5">{routeSummary}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Travellers</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {passengers.length} {passengers.length === 1 ? "Passenger" : "Passengers"} (
                      {passengers.map((p) => `${p.firstName} ${p.lastName}`).join(", ")})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Callback Contact</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {normalizePhoneInput(contactPhone)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">
                    Special Requests / Preferred Callback Time (Optional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    placeholder="e.g. Please call on WhatsApp after 5 PM, wheelchair assistance needed, or alternate timing options..."
                    value={specialRequests}
                    onChange={(e) => setSpecialRequests(e.target.value)}
                    className="w-full rounded-lg border border-input bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer pt-1">
                  <Checkbox
                    checked={acceptedTerms}
                    onCheckedChange={(c) => setAcceptedTerms(c === true)}
                  />
                  <span>
                    I confirm all traveller names match government ID/passport and accept the airline
                    fare rules, cancellation policy, and Flywidus Terms & Conditions.
                  </span>
                </label>

                <Button
                  type="button"
                  variant="cta"
                  size="lg"
                  disabled={!acceptedTerms || submitting}
                  onClick={handleSubmitBookingLead}
                  className="w-full"
                >
                  <Send className="h-4 w-4" />
                  {submitting
                    ? "Submitting Booking Request..."
                    : `Submit Booking Request (${formatCurrency(grandTotal, offer.fareBreakdown.currency)})`}
                </Button>
              </div>
            )}
          </div>

          {/* Right Sticky Fare Summary */}
          <aside className="lg:col-span-4 space-y-4 sticky top-20">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <h3 className="text-base font-extrabold text-slate-900 border-b pb-3">
                Fare Summary
              </h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Base Fare</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(
                      offer.fareBreakdown.baseFare + (activeFamily?.priceDelta ?? 0),
                      offer.fareBreakdown.currency
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Taxes & Fees</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(
                      offer.fareBreakdown.supplierTaxes +
                        offer.fareBreakdown.markupAmount +
                        offer.fareBreakdown.convenienceFee +
                        offer.fareBreakdown.gstOnConvenienceFee,
                      offer.fareBreakdown.currency
                    )}
                  </span>
                </div>
                {ancillaryTotal > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Baggage, Meals & Seats</span>
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(ancillaryTotal, offer.fareBreakdown.currency)}
                    </span>
                  </div>
                )}
                {appliedCoupon && appliedCoupon.discount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-semibold">
                    <span>Promo ({appliedCoupon.code})</span>
                    <span className="tabular-nums">
                      -{formatCurrency(appliedCoupon.discount, offer.fareBreakdown.currency)}
                    </span>
                  </div>
                )}
              </div>

              <div className="border-t pt-3 flex items-baseline justify-between">
                <span className="text-base font-extrabold text-slate-900">Estimated Total</span>
                <span className="text-2xl font-extrabold text-blue-700 tabular-nums">
                  {formatCurrency(grandTotal, offer.fareBreakdown.currency)}
                </span>
              </div>

              {/* Coupon Input */}
              <div className="pt-3 border-t space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                  <Tag className="h-3.5 w-3.5 text-orange-500" /> Apply Promo Code
                </label>
                <div className="flex gap-2">
                  <Input
                    placeholder="e.g. FLYFIRST"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    className="h-9 font-mono text-xs"
                  />
                  <Button type="button" size="sm" variant="outline" onClick={handlePreviewCoupon}>
                    Apply
                  </Button>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                No card or advance payment charged online. Submit your booking request and our
                specialist will confirm your seat & issue your e-ticket.
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
