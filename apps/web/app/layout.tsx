import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk, JetBrains_Mono } from "next/font/google";
import { OG_IMAGE_URL, SITE_NAME, SITE_URL } from "@/lib/seo";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Mene Tools — Free Private Browser Utilities for PDFs, Images, Video & Code",
    template: "%s",
  },
  description:
    "29 fast, browser-native utilities for PDFs, images, video & audio transcription, audio compression, video-to-MP3 conversion, AI metadata removal, and code. 100% private client-side execution with zero uploads.",
  applicationName: SITE_NAME,
  category: "technology",
  keywords: [
    "developer tools",
    "online utilities",
    "free PDF tools",
    "image converter",
    "image compressor",
    "AI metadata remover",
    "EXIF remover",
    "C2PA remover",
    "video metadata remover",
    "video transcriber",
    "audio transcriber",
    "video to audio",
    "video to mp3",
    "audio compressor",
    "regex tester",
    "JSON formatter",
    "QR generator",
    "voice recorder",
    "audio cutter",
    "client-side web tools",
  ],
  authors: [{ name: "Mene Ecosystem", url: "https://mene.app" }],
  creator: "Mene",
  publisher: "Mene",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/mene_tools_circle.png", type: "image/png" },
      { url: "/favicon.ico" },
    ],
    shortcut: "/mene_tools_circle.png",
    apple: "/mene_tools_circle.png",
  },
  openGraph: {
    title: "Mene Tools — Private Everyday Browser Utilities",
    description:
      "Fast, browser-native utilities for PDFs, images, video, AI metadata removal, and code. 100% private and client-side.",
    url: SITE_URL,
    siteName: SITE_NAME,
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "Mene Tools — Private everyday browser utilities",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Mene Tools — Private Everyday Browser Utilities",
    description:
      "29 free, private browser-native utilities for PDFs, images, video & audio transcription, audio compression, AI metadata removal, and code. Zero uploads.",
    images: [OG_IMAGE_URL],
  },
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      noimageindex: false,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} scroll-smooth`}
      suppressHydrationWarning
    >
      <head>
        {/* Anti-flash script for the Theme Switcher */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  const storedTheme = localStorage.getItem('theme');
                  const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                  if (storedTheme === 'dark' || (!storedTheme && systemPrefersDark)) {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="bg-white text-zinc-950 dark:bg-[#0a0a0b] dark:text-zinc-50 font-sans antialiased selection:bg-orange-500/20 transition-colors duration-200">
        <a className="skip-link" href="#main-content">Skip to content</a>
        <div className="workspace-shell">{children}</div>
      </body>
    </html>
  );
}
