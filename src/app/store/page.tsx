import type { Metadata } from "next";
import { StoreLoader } from "@/features/store/store-loader";

export const metadata: Metadata = { title: "Rental store", description: "Browse event furniture, lighting and staging for hire, check dates and request a booking." };

export default function StorePage() {
  return <StoreLoader />;
}
