"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { CanonicalPricedOffer } from "@/types/flight";

interface BookingDraftState {
  selectedOffer: CanonicalPricedOffer | null;
  selectedFareFamilyId: string;
  setSelectedOffer: (offer: CanonicalPricedOffer, fareFamilyId?: string) => void;
  clearDraft: () => void;
}

export const useBookingStore = create<BookingDraftState>()(
  persist(
    (set) => ({
      selectedOffer: null,
      selectedFareFamilyId: "saver",
      setSelectedOffer: (offer, fareFamilyId = "saver") =>
        set({ selectedOffer: offer, selectedFareFamilyId: fareFamilyId }),
      clearDraft: () => set({ selectedOffer: null, selectedFareFamilyId: "saver" }),
    }),
    {
      name: "flywidus-booking-draft",
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);

