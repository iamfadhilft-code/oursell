import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppInitializer } from '@/components/common/AppInitializer';
import { PwaManager } from '@/components/pwa/PwaManager';

export const metadata: Metadata = {
  title: 'OURSELL POS — Enterprise Retail & Restaurant Operating System',
  description:
    'A unified SaaS platform for high-speed sales, offline billing, multi-store inventory, Khata credit, and intelligent business analytics.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/favicon-32x32.png',
    apple: '/apple-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'OURSELL',
  },
};

export const viewport: Viewport = {
  themeColor: '#10B981',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen">
        <AppInitializer>{children}</AppInitializer>
        <PwaManager />
      </body>
    </html>
  );
}
