'use client';

import { useEffect } from 'react';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { useToastStore, type ToastMessage } from '@/stores/toasts';

function ToastItem({ toast }: { toast: ToastMessage }) {
  const dismissToast = useToastStore((state) => state.dismissToast);

  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => dismissToast(toast.id),
      toast.duration,
    );
    return () => window.clearTimeout(timeoutId);
  }, [dismissToast, toast.duration, toast.id]);

  const isError = toast.kind === 'error';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
      className={`flex items-start gap-3 rounded-xl border bg-[var(--card)] p-3 text-sm text-[var(--fg)] shadow-lg sm:p-4 ${
        isError ? 'border-[var(--critical)]' : 'border-[var(--success)]'
      }`}
    >
      {isError ? (
        <CircleAlert
          aria-hidden="true"
          size={18}
          className="mt-0.5 shrink-0 text-[var(--critical)]"
        />
      ) : (
        <CircleCheck
          aria-hidden="true"
          size={18}
          className="mt-0.5 shrink-0 text-[var(--success)]"
        />
      )}
      <p className="min-w-0 flex-1">{toast.message}</p>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => dismissToast(toast.id)}
        className="shrink-0 rounded p-1 text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]"
      >
        <X aria-hidden="true" size={16} />
      </button>
    </div>
  );
}

export function ToastViewport() {
  const toasts = useToastStore((state) => state.toasts);

  return (
    <div className="pointer-events-none fixed right-3 top-3 z-[120] flex w-[calc(100vw-1.5rem)] max-w-sm flex-col gap-2 sm:right-6 sm:top-6">
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto">
          <ToastItem toast={toast} />
        </div>
      ))}
    </div>
  );
}
