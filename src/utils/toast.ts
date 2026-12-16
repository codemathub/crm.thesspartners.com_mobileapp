export type ToastType = 'success' | 'error' | 'info';

export interface ToastPayload {
  id: number;
  title: string;
  body?: string;
  type?: ToastType;
}

type ToastListener = (toast: ToastPayload) => void;
const listeners = new Set<ToastListener>();
let nextToastId = 1;
let lastToastKey = '';
let lastToastAt = 0;

export const showToast = (title: string, body?: string, type: ToastType = 'info') => {
  const key = `${type}|${title}|${body || ''}`;
  const now = Date.now();
  if (key === lastToastKey && now - lastToastAt < 2500) {
    return;
  }
  lastToastKey = key;
  lastToastAt = now;
  const payload: ToastPayload = { id: nextToastId++, title, body, type };
  listeners.forEach((fn) => fn(payload));
};

export const subscribeToast = (fn: ToastListener) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
