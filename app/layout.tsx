import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Archivo, Big_Shoulders, Big_Shoulders_Stencil, IBM_Plex_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { ConvexClientProvider } from "@/components/providers/ConvexClientProvider";
import "react-day-picker/style.css";
import "./globals.css";

const display = Big_Shoulders({ subsets: ["latin"], variable: "--font-big-shoulders", display: "swap", adjustFontFallback: false });
const stencil = Big_Shoulders_Stencil({ subsets: ["latin"], variable: "--font-big-shoulders-stencil", display: "swap", adjustFontFallback: false });
const sans = Archivo({ subsets: ["latin"], variable: "--font-archivo", axes: ["wdth"], display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "LendLoop — borrow what you need, lend what you don't", template: "%s · LendLoop" },
  description: "A neighbourhood tool-lending board. List the tools you're happy to lend and borrow the ones you need.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${stencil.variable} ${sans.variable} ${mono.variable} h-full`}>
      <body className="min-h-full flex flex-col">
        <ClerkProvider
          appearance={{
            variables: {
              colorPrimary: "#24503a",
              colorForeground: "#17211b",
              colorBackground: "#f8f9f6",
              borderRadius: "10px",
              fontFamily: "var(--font-archivo)",
            },
          }}
        >
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </ClerkProvider>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: { background: "#17211b", color: "#f8f9f6", border: "none", fontFamily: "var(--font-archivo)" },
          }}
        />
      </body>
    </html>
  );
}
