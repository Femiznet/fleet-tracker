import { Inter } from 'next/font/google';
import './global.css';
import { AppShell } from '@/components/AppShell';
import { ToastViewport } from '@/components/ToastViewport';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[var(--bg)] text-[var(--fg)] antialiased">
        <AppShell>{children}</AppShell>
        <ToastViewport />
      </body>
    </html>
  );
}
