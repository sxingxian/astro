import type { Viewport } from "next";
import type { ReactNode } from "react";
import { metadataFor, Shell } from "@/components/Shell";
import "../globals.css";

export const metadata = metadataFor("en");
export const viewport: Viewport = { themeColor: "#06080F", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <Shell lang="en">{children}</Shell>;
}
