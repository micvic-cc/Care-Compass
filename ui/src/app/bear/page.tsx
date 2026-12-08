import type { Metadata } from "next";
import { BearReview } from "./bear-review";

export const metadata: Metadata = {
  title: "Bear animations",
};

export default function BearPage() {
  return <BearReview />;
}
