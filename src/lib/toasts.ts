'use client';

import { useToastStore, type ToastKind } from '@/stores/toasts';

export function showToast(kind: ToastKind, message: string) {
  useToastStore.getState().showToast(kind, message);
}
