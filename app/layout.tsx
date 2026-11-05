import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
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
  description: "A neighbourhood tool library. List the tools you're happy to lend and borrow the ones you need.",
  applicationName: "LendLoop",
  appleWebApp: { capable: true, title: "LendLoop", statusBarStyle: "black" },
  formatDetection: { telephone: false },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#141414",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${stencil.variable} ${sans.variable} ${mono.variable} h-full`}>
      <body className="min-h-full flex flex-col">
        <ClerkProvider
          appearance={{
            variables: {
              colorPrimary: "#141414",
              colorPrimaryForeground: "#ffd21f",
              colorForeground: "#141414",
              colorMutedForeground: "#5e5348",
              colorBackground: "#fffaf0",
              colorInput: "#ffffff",
              colorInputForeground: "#141414",
              colorDanger: "#c0221b",
              colorSuccess: "#0b6b3a",
              borderRadius: "0px",
              fontFamily: "var(--font-archivo)",
            },
          }}
        >
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </ClerkProvider>
        <Toaster
          position="top-center"
          offset={80}
          mobileOffset={80}
          toastOptions={{
            style: {
              background: "#141414",
              color: "#f2e3bf",
              border: "2.5px solid #ffd21f",
              borderRadius: 0,
              boxShadow: "4px 4px 0 0 #ffd21f",
              fontFamily: "var(--font-archivo)",
              fontWeight: 600,
            },
          }}
        />
      </body>
    </html>
  );
}
