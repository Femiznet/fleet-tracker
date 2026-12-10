'use client';

import { create } from 'zustand';

export type ToastKind = 'success' | 'error';

export type ToastMessage = {
  id: string;
  kind: ToastKind;
  message: string;
  duration: number;
  dedupeKey: string;
};

type ToastStore = {
  toasts: ToastMessage[];
  showToast: (
    kind: ToastKind,
    message: string,
    dedupeKey?: string,
  ) => void;
  dismissToast: (id: string) => void;
};

let nextToastId = 0;
const toastDedupeWindowMs = 4000;

function wasToastShownRecently(dedupeKey: string): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const storageKey = `fleet-tracker:toast:${encodeURIComponent(dedupeKey)}`;
    const previousShownAt = Number(window.localStorage.getItem(storageKey));
    const now = Date.now();
    if (
      Number.isFinite(previousShownAt) &&
      previousShownAt > 0 &&
      now - previousShownAt < toastDedupeWindowMs
    ) {
      return true;
    }
    window.localStorage.setItem(storageKey, String(now));
  } catch {
    return false;
  }

  return false;
}

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  showToast: (kind, message, dedupeKey) => {
    const resolvedDedupeKey = dedupeKey ?? `${kind}:${message}`;
    if (wasToastShownRecently(resolvedDedupeKey)) return;

    set((state) => {
      if (
        state.toasts.some(
          (toast) =>
            toast.dedupeKey === resolvedDedupeKey &&
            toast.kind === kind &&
            toast.message === message,
        )
      ) {
        return state;
      }

      return {
        toasts: [
          ...state.toasts.slice(-3),
          {
            id: `${Date.now()}-${++nextToastId}`,
            kind,
            message,
            duration: toastDedupeWindowMs,
            dedupeKey: resolvedDedupeKey,
          },
        ],
      };
    });
  },
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
}));
