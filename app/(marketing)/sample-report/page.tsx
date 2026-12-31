import type { Metadata } from "next";
import { MarketingShell } from "../_components/marketing-shell";
import { SampleReportPage } from "@/src/components/sample-report/SampleReportPage";

export const metadata: Metadata = {
  title: "Sample Report",
  description:
    "Read a report EarnSigma wrote for an invented creator, so you know what yours delivers before you pay.",
  openGraph: {
    title: "EarnSigma Sample Report — See exactly what you get",
    description:
      "What EarnSigma wrote from an invented creator's files: Business Health, platform mix, findings and next actions.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "EarnSigma Sample Report",
    description:
      "What EarnSigma wrote from an invented creator's files: Business Health, platform mix, findings and next actions.",
  },
};

export default function SampleReportRoute() {
  return (
    <MarketingShell>
      <SampleReportPage />
    </MarketingShell>
  );
}
