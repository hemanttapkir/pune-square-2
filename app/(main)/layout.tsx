import React from 'react';
import type { Metadata, Viewport } from 'next';
import { Fraunces, Work_Sans, Space_Grotesk } from 'next/font/google';
import AppChrome from '@/components/AppChrome';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
});

const workSans = Work_Sans({
  subsets: ['latin'],
  variable: '--font-work-sans',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'Pune RERA — Real Estate Blueprint for Pune',
  description:
    "An independent, informational guide to Pune's residential real estate — corridors, current launches, and the paperwork that matters.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${workSans.variable} ${spaceGrotesk.variable}`}
      suppressHydrationWarning>
        
  <body suppressHydrationWarning>
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}
