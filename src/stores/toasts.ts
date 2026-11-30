'use client';

import { create } from 'zustand';

export type ToastKind = 'success' | 'error';

export type ToastMessage = {
  id: string;
  kind: ToastKind;
  message: string;
  duration: number;
};

type ToastStore = {
  toasts: ToastMessage[];
  showToast: (kind: ToastKind, message: string) => void;
  dismissToast: (id: string) => void;
};

let nextToastId = 0;

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  showToast: (kind, message) =>
    set((state) => ({
      toasts: [
        ...state.toasts.slice(-3),
        {
          id: `${Date.now()}-${++nextToastId}`,
          kind,
          message,
          duration: 4000,
        },
      ],
    })),
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
}));
