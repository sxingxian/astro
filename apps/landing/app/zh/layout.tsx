import type { Viewport } from "next";
import type { ReactNode } from "react";
import { metadataFor, Shell } from "@/components/Shell";
import "../globals.css";

export const metadata = metadataFor("zh");
export const viewport: Viewport = { themeColor: "#0B0B14", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <Shell lang="zh">{children}</Shell>;
}
