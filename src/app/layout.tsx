import type { Metadata, Viewport } from 'next';
import { Montserrat } from 'next/font/google';
import './globals.css';
import { AppInitializer } from '@/components/common/AppInitializer';
import { PwaManager } from '@/components/pwa/PwaManager';
import { NewYear2027Theme } from '@/components/common/NewYear2027Theme';

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-montserrat',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'OURSELL — Modern Retail & POS Operating System',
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
    statusBarStyle: 'default',
    title: 'OURSELL',
  },
};

export const viewport: Viewport = {
  themeColor: '#25A56A',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

// Capture beforeinstallprompt BEFORE React hydrates so Chrome/Edge/Android never lose the native install event
const EARLY_INSTALL_CAPTURE_SCRIPT = `
(function(){
  if (typeof window === 'undefined') return;
  window.__oursellDeferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    window.__oursellDeferredInstallPrompt = e;
    window.dispatchEvent(new CustomEvent('oursell:install-prompt-ready'));
  });
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={montserrat.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EARLY_INSTALL_CAPTURE_SCRIPT }} />
      </head>
      <body className="antialiased min-h-screen font-sans bg-[#FAF3E6] text-[#24212C]">
        <AppInitializer>{children}</AppInitializer>
        <NewYear2027Theme />
        <PwaManager />
      </body>
    </html>
  );
}
