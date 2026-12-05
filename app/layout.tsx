import type { Metadata } from "next";
import { Inter, Noto_Sans_Bengali } from "next/font/google";
import { headers } from "next/headers";
import { connection } from "next/server";
import Navbar from "@/components/Navbar";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoSansBengali = Noto_Sans_Bengali({
  subsets: ["bengali", "latin"],
  variable: "--font-bengali",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Campus Connect",
  description:
    "University event discovery, registration, and cross-university department discussions.",
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('cc-theme');if(s==='dark'||s==='light'){document.documentElement.setAttribute('data-theme',s);}else if(window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.setAttribute('data-theme','dark');}else{document.documentElement.setAttribute('data-theme','light');}}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();
  const headerStore = await headers();
  const nonce = headerStore.get("x-nonce") ?? undefined;

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${notoSansBengali.variable}`}
    >
      <head>
        <script nonce={nonce}>{THEME_INIT_SCRIPT}</script>
      </head>
      <body className="min-h-screen antialiased flex flex-col">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <Navbar />
        <div id="main-content" tabIndex={-1} className="flex-1">
          {children}
        </div>
      </body>
    </html>
  );
}
