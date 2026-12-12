"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { format, parseISO } from "date-fns";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Lock,
  Luggage,
  Plane,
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
import { cn, convertFromInr, formatCurrency, formatDuration } from "@/lib/utils";
import type { CanonicalPricedOffer } from "@/types/flight";
import type { PaymentGatewayType } from "@/types/payment";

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
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [gateway, setGateway] = useState<PaymentGatewayType>("RAZORPAY");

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

  const [confirmedBooking, setConfirmedBooking] = useState<{
    bookingRef: string;
    pnr: string | null;
    status: string;
    totalAmount: number;
    currency: string;
  } | null>(null);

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
        res.json().then((json: { success: boolean; data?: { offer: CanonicalPricedOffer }; error?: { message: string } }) => ({
          ok: res.ok,
          json,
        }))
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

  const grandTotal = useMemo(() => {
    if (!offer) return 0;
    const base =
      offer.fareBreakdown.totalAmount +
      (activeFamily?.priceDelta ?? 0) +
      ancillaryTotal -
      (appliedCoupon?.discount ?? 0);
    return Math.max(1, base);
  }, [offer, activeFamily, ancillaryTotal, appliedCoupon]);

  const isInternational = useMemo(() => {
    if (!offer) return false;
    const indianCodes = new Set(["DEL", "BOM", "BLR", "HYD", "MAA", "CCU", "GOI", "GOX", "AMD", "PNQ", "COK", "JAI", "LKO", "GAU", "SXR", "IXC", "PAT", "BBI", "VNS", "TRV"]);
    return offer.legs.some((l) => !indianCodes.has(l.originIata) || !indianCodes.has(l.destinationIata));
  }, [offer]);

  function updatePassenger(index: number, patch: Partial<PassengerFormState>) {
    setPassengers((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }

  function handlePreviewCoupon() {
    const code = couponCode.trim().toUpperCase();
    if (!code || !offer) return;
    const currency = offer.fareBreakdown.currency;
    if (code === "FLYFIRST") {
      setAppliedCoupon({ code, discount: convertFromInr(600, currency) });
      setError(null);
    } else if (code === "INTLFLY10" && isInternational) {
      setAppliedCoupon({
        code,
        discount: Math.min(convertFromInr(3000, currency), Math.round(grandTotal * 0.08 * 100) / 100),
      });
      setError(null);
    } else {
      setAppliedCoupon({ code, discount: 0 });
    }
  }

  async function handleProceedToPayment() {
    if (!offer) return;
    setError(null);
    setSubmitting(true);

    try {
      // 1. Create Idempotent Booking in PENDING_PAYMENT
      const bookingRes = await fetch("/api/v1/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey,
          offerId: offer.offerId,
          fareFamilyId,
          contact: { email: effectiveEmail, phone: contactPhone },
          gst: wantGst ? { gstin, companyName } : null,
          couponCode: appliedCoupon?.code || "",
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
              firstName: p.firstName,
              lastName: p.lastName,
              gender: p.gender,
              dateOfBirth: p.dateOfBirth,
              nationality: p.nationality,
              passportNumber: p.passportNumber || undefined,
              passportExpiry: p.passportExpiry || undefined,
              ancillaries: {
                baggageCode: p.baggageCode || undefined,
                mealCode: p.mealCode || undefined,
                seatNumber: p.seatNumber || undefined,
                ancillaryTotal: bagPrice + mealPrice + seatPrice,
              },
            };
          }),
        }),
      });

      const bookingJson = (await bookingRes.json()) as {
        success: boolean;
        data?: { booking: { bookingRef: string; totalAmount: number; currency: string } };
        error?: { message: string };
      };
      if (!bookingRes.ok || !bookingJson.success || !bookingJson.data) {
        throw new Error(bookingJson.error?.message ?? "Unable to create booking");
      }

      const createdBooking = bookingJson.data.booking;

      // 2. Initiate Payment Order
      const payInitRes = await fetch("/api/v1/payments/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingRef: createdBooking.bookingRef,
          gateway,
        }),
      });
      const payInitJson = (await payInitRes.json()) as {
        success: boolean;
        data?: {
          order: {
            gateway: "RAZORPAY" | "CASHFREE" | "STRIPE";
            gatewayOrderId: string;
            paymentSessionId?: string;
            cashfreeMode?: "sandbox" | "production";
            clientSecret?: string;
            checkoutUrl?: string;
            publicKey?: string;
            amountMinor: number;
            currency: string;
            sandboxSimulated?: boolean;
          };
        };
        error?: { message: string };
      };
      if (!payInitRes.ok || !payInitJson.success || !payInitJson.data) {
        throw new Error(payInitJson.error?.message ?? "Payment order initiation failed");
      }

      const order = payInitJson.data.order;

      const loadGatewayScript = (src: string) =>
        new Promise<boolean>((resolve) => {
          if (document.querySelector(`script[src="${src}"]`)) {
            resolve(true);
            return;
          }
          const script = document.createElement("script");
          script.src = src;
          script.async = true;
          script.onload = () => resolve(true);
          script.onerror = () => resolve(false);
          document.body.appendChild(script);
        });

      let gatewayPaymentId: string | undefined;
      let signature: string | undefined;

      if (order.sandboxSimulated) {
        gatewayPaymentId = `dev_pay_${Date.now()}`;
      } else if (order.gateway === "RAZORPAY") {
        const loaded = await loadGatewayScript("https://checkout.razorpay.com/v1/checkout.js");
        const RazorpayCtor = (
          window as unknown as {
            Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
          }
        ).Razorpay;
        if (!loaded || !RazorpayCtor || !order.publicKey) {
          throw new Error("Unable to initialize Razorpay Checkout SDK");
        }
        const rzpResult = await new Promise<{
          razorpay_payment_id: string;
          razorpay_signature: string;
        }>((resolve, reject) => {
          const rzp = new RazorpayCtor({
            key: order.publicKey,
            amount: order.amountMinor,
            currency: order.currency,
            name: "Flywidus",
            description: `Flight Booking ${createdBooking.bookingRef}`,
            order_id: order.gatewayOrderId,
            handler: (resp: { razorpay_payment_id: string; razorpay_signature: string }) =>
              resolve(resp),
            modal: {
              ondismiss: () => reject(new Error("Payment was cancelled before completion")),
            },
          });
          rzp.open();
        });
        gatewayPaymentId = rzpResult.razorpay_payment_id;
        signature = rzpResult.razorpay_signature;
      } else if (order.gateway === "CASHFREE") {
        const loaded = await loadGatewayScript("https://sdk.cashfree.com/js/v3/cashfree.js");
        const CashfreeFactory = (
          window as unknown as {
            Cashfree?: (opts: { mode: "sandbox" | "production" }) => {
              checkout: (opts: { paymentSessionId: string; redirectTarget: string }) => Promise<{
                error?: { message?: string };
              }>;
            };
          }
        ).Cashfree;
        if (!loaded || !CashfreeFactory || !order.paymentSessionId) {
          throw new Error("Unable to initialize Cashfree Checkout SDK");
        }
        const cf = CashfreeFactory({ mode: order.cashfreeMode ?? "sandbox" });
        const cfRes = await cf.checkout({
          paymentSessionId: order.paymentSessionId,
          redirectTarget: "_modal",
        });
        if (cfRes?.error) {
          throw new Error(cfRes.error.message ?? "Cashfree payment failed or was cancelled");
        }
      } else if (order.gateway === "STRIPE") {
        if (order.checkoutUrl) {
          window.location.href = order.checkoutUrl;
          return;
        }
        throw new Error(
          "Stripe PaymentIntent was initialized, but live card collection requires Stripe Elements on the client."
        );
      }

      // 3. Verify Payment & Trigger Supplier PNR Issuance
      const verifyRes = await fetch("/api/v1/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingRef: createdBooking.bookingRef,
          gateway,
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId,
          signature,
        }),
      });
      const verifyJson = (await verifyRes.json()) as {
        success: boolean;
        data?: { captured: boolean; bookingStatus: string; pnr?: string | null };
        error?: { message: string };
      };

      if (!verifyRes.ok || !verifyJson.success || !verifyJson.data) {
        throw new Error(verifyJson.error?.message ?? "Payment verification failed");
      }

      setConfirmedBooking({
        bookingRef: createdBooking.bookingRef,
        pnr: verifyJson.data.pnr ?? null,
        status: verifyJson.data.bookingStatus,
        totalAmount: Number(createdBooking.totalAmount),
        currency: createdBooking.currency,
      });
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking checkout failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingOffer) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center space-y-3">
        <div className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        <p className="text-sm font-semibold text-slate-600">
          Verifying live airline fare availability & rules...
        </p>
      </div>
    );
  }

  if (!offer) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4">
        <AlertCircle className="mx-auto h-12 w-12 text-orange-500" />
        <h1 className="text-2xl font-extrabold text-slate-900">Flight Offer Expired</h1>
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
          { num: 3, label: "Payment" },
          { num: 4, label: "PNR & E-Ticket" },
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

      {step === 4 && confirmedBooking ? (
        <div
          className={cn(
            "mx-auto max-w-3xl rounded-3xl border bg-white p-8 shadow-lg text-center space-y-5",
            confirmedBooking.status === "TICKETING_FAILED"
              ? "border-red-200"
              : "border-emerald-200"
          )}
        >
          <div
            className={cn(
              "mx-auto flex h-16 w-16 items-center justify-center rounded-full",
              confirmedBooking.status === "TICKETING_FAILED"
                ? "bg-red-50 text-red-600"
                : "bg-emerald-50 text-emerald-600"
            )}
          >
            {confirmedBooking.status === "TICKETING_FAILED" ? (
              <AlertCircle className="h-10 w-10" />
            ) : (
              <CheckCircle2 className="h-10 w-10" />
            )}
          </div>
          <Badge
            variant={
              confirmedBooking.status === "CONFIRMED"
                ? "success"
                : confirmedBooking.status === "TICKETING_FAILED"
                ? "destructive"
                : "warning"
            }
          >
            {confirmedBooking.status}
          </Badge>
          <h1 className="text-3xl font-extrabold text-slate-900">
            {confirmedBooking.status === "CONFIRMED"
              ? "Flight Ticket Confirmed!"
              : confirmedBooking.status === "TICKETING_FAILED"
              ? "Ticketing Not Completed"
              : "Payment Captured — Confirming Ticket"}
          </h1>
          <p className="text-sm text-slate-600">
            {confirmedBooking.status === "TICKETING_FAILED" ? (
              <>
                Supplier PNR issuance could not be completed for{" "}
                <strong>{confirmedBooking.bookingRef}</strong> (for example, live supplier balance
                orders are blocked during simulated dev payments). No airline ticket was issued and
                refund protection applies automatically.
              </>
            ) : (
              <>
                Your confirmation e-ticket and tax invoice have been dispatched to{" "}
                <strong>{effectiveEmail}</strong> and <strong>{contactPhone}</strong>.
              </>
            )}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-2xl bg-slate-50 p-5 text-left border border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Flywidus Booking Ref</div>
              <div className="font-mono text-lg font-extrabold text-slate-900">
                {confirmedBooking.bookingRef}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Airline PNR</div>
              <div className="font-mono text-lg font-extrabold text-blue-700">
                {confirmedBooking.pnr ??
                  (confirmedBooking.status === "TICKETING_FAILED" ? "NOT ISSUED" : "PROCESSING")}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Amount Paid</div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(confirmedBooking.totalAmount, confirmedBooking.currency)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-3">
            {confirmedBooking.status === "CONFIRMED" && (
              <Button variant="accent" size="lg" asChild>
                <a href={`/api/v1/bookings/${encodeURIComponent(confirmedBooking.bookingRef)}/eticket`}>
                  <Download className="h-4 w-4" /> Download E-Ticket PDF
                </a>
              </Button>
            )}
            <Button variant="outline" size="lg" asChild>
              <Link href="/dashboard">Go to My Trips</Link>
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
                    <div key={sIdx} className="flex flex-wrap items-center justify-between gap-3 text-sm pt-2 border-t border-slate-200/70">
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
                        Check-in: <strong>{activeFamily?.baggageCheckIn ?? seg.baggageCheckIn}</strong> · Cabin:{" "}
                        <strong>{seg.baggageCabin}</strong>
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
                    <label className="text-xs font-bold text-slate-700">E-Ticket Email *</label>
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
                      Mobile Number (for PNR SMS) *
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
                        if (
                          !effectiveEmail ||
                          contactPhone.length < 10 ||
                          passengers.some((p) => !p.firstName || !p.lastName)
                        ) {
                          setError("Please fill all passenger names, email and mobile number.");
                          return;
                        }
                        setError(null);
                        setStep(3);
                      }}
                    >
                      Proceed to Payment
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Step 3: Payment Gateway Selection */}
            {step === 3 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-blue-600" />
                  Select Secure Payment Gateway
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        id: "RAZORPAY" as const,
                        title: "Razorpay",
                        desc: "UPI, RuPay, Cards & NetBanking",
                      },
                      {
                        id: "CASHFREE" as const,
                        title: "Cashfree Payments",
                        desc: "Instant UPI & Indian Banks",
                      },
                      {
                        id: "STRIPE" as const,
                        title: "Stripe Global",
                        desc: "International Visa / Mastercard / Amex",
                      },
                    ] as const
                  ).map((gw) => (
                    <button
                      key={gw.id}
                      type="button"
                      onClick={() => setGateway(gw.id)}
                      className={cn(
                        "rounded-xl border p-4 text-left transition-all cursor-pointer",
                        gateway === gw.id
                          ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20"
                          : "border-slate-200 hover:border-slate-300"
                      )}
                    >
                      <div className="font-extrabold text-sm text-slate-900">{gw.title}</div>
                      <div className="text-xs text-slate-500 mt-1">{gw.desc}</div>
                    </button>
                  ))}
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer pt-2">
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
                  onClick={handleProceedToPayment}
                  className="w-full"
                >
                  <Lock className="h-4 w-4" />
                  {submitting
                    ? "Processing Payment & Confirming PNR..."
                    : `Pay ${formatCurrency(grandTotal, offer.fareBreakdown.currency)} & Issue Ticket`}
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
                <span className="text-base font-extrabold text-slate-900">Total Amount</span>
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
                Your ticket is confirmed only after live supplier PNR verification. Failed issuance
                after payment triggers automatic refund protection.
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

