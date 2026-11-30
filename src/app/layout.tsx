import { Inter } from 'next/font/google';
import './global.css';
import { ToastViewport } from '@/components/ToastViewport';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[var(--bg)] text-[var(--fg)] antialiased">
        {children}
        <ToastViewport />
      </body>
    </html>
  );
}
