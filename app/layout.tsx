import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { ConvexClientProvider } from "@/components/providers/ConvexClientProvider";
import { ToastLayer } from "@/components/ui/ToastLayer";
import { DESCRIPTION, shareCard, SITE_URL } from "@/lib/site";
import "react-day-picker/style.css";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: { default: "LendLoop — borrow what you need, lend what you don't", template: "%s · LendLoop" },
  description: DESCRIPTION,
  applicationName: "LendLoop",
  appleWebApp: { capable: true, title: "LendLoop", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  ...shareCard,
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} h-full`}>
      <body className="min-h-full flex flex-col">
        <ClerkProvider
          appearance={{
            options: { logoImageUrl: "/icon.svg" },
            variables: {
              colorPrimary: "#18181b",
              colorPrimaryForeground: "#ffffff",
              colorForeground: "#18181b",
              colorMutedForeground: "#61646b",
              colorBackground: "#ffffff",
              colorInput: "#ffffff",
              colorInputForeground: "#18181b",
              colorDanger: "#a61b1b",
              colorSuccess: "#0f766e",
              borderRadius: "10px",
              fontFamily: "var(--font-geist)",
            },
          }}
        >
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </ClerkProvider>
        <ToastLayer>
          <Toaster
            position="top-center"
            offset={80}
            mobileOffset={80}
            toastOptions={{
              style: {
                background: "#ffffff",
                color: "#18181b",
                border: "1px solid #e7e7e4",
                borderRadius: 12,
                boxShadow: "0 8px 24px rgb(0 0 0 / 0.08)",
                fontFamily: "var(--font-geist)",
                fontWeight: 500,
              },
            }}
          />
        </ToastLayer>
      </body>
    </html>
  );
}
