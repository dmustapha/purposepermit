import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = { other: { "ory-verify": "orynth-a2d4b0fdfab0444e94fcec835f724e1f" }, title: "PurposePermit", description: "Private one-use research compute capability" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
