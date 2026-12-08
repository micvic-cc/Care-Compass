import type { Metadata } from "next";
import { StatesReview } from "./states-review";

export const metadata: Metadata = {
  title: "Chat states",
};

export default function StatesPage() {
  return <StatesReview />;
}
