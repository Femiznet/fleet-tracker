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
      className={`motion-safe:animate-[toast-enter_180ms_ease-out] flex items-start gap-3 rounded-xl border bg-[var(--card)] p-3 text-sm text-[var(--fg)] shadow-lg sm:p-4 ${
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
      <p className="min-w-0 flex-1 break-words leading-5 [overflow-wrap:anywhere]">
        {toast.message}
      </p>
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
    <div className="pointer-events-none fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[120] mx-auto flex max-h-[min(60dvh,28rem)] w-auto max-w-sm flex-col gap-2 overflow-y-auto sm:inset-x-auto sm:right-6 sm:top-6 sm:bottom-auto sm:mx-0 sm:w-[min(24rem,calc(100vw-3rem))]">
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto">
          <ToastItem toast={toast} />
        </div>
      ))}
    </div>
  );
}
