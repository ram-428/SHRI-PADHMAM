import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Providers } from "@/components/providers";
import { Toaster } from "@/components/ui/toaster";
import { publicEnv } from "@/config/public-env";
import {
  DEFAULT_ACCENT,
  DEFAULT_THEME,
  THEME_BOOTSTRAP_SCRIPT,
  accentStyle,
  serializeAccent,
} from "@/constants/theme";

import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: publicEnv.NEXT_PUBLIC_APP_NAME,
    template: `%s · ${publicEnv.NEXT_PUBLIC_APP_NAME}`,
  },
  description: "Administration and reporting for the ERP platform.",
  // An internal business system should never appear in a search index.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-accent={serializeAccent(DEFAULT_ACCENT)}
      style={accentStyle(DEFAULT_ACCENT)}
      suppressHydrationWarning
    >
      <body className="bg-background text-foreground min-h-dvh antialiased">
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <Providers theme={DEFAULT_THEME} accent={DEFAULT_ACCENT}>
          {children}
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
