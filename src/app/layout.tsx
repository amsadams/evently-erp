import type { Metadata, Viewport } from "next";
import { themeBootScript } from "@/lib/theme-boot";
import { PwaRegister } from "@/components/pwa/pwa-register";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Evently — Event Management ERP", template: "%s · Evently ERP" },
  description: "Event management ERP for weddings, corporate events and brand activations.",
  applicationName: "Evently ERP",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Evently", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="violet" suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before first paint (no flash of the wrong theme). */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      {/* Browser extensions often inject attributes on <body> before React hydrates; ignore that harmless mismatch. */}
      <body suppressHydrationWarning>{children}<PwaRegister /></body>
    </html>
  );
}
