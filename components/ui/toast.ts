import { useSyncExternalStore } from "react";

/** A tiny message queue, so any client code can tell the person something. */
export interface Toast {
  id: number;
  message: string;
}

const NONE: Toast[] = [];
let toasts = NONE;
let nextId = 1;
const listeners = new Set<() => void>();

const publish = (next: Toast[]) => {
  toasts = next;
  listeners.forEach((listener) => listener());
};

export const dismissToast = (id: number) =>
  publish(toasts.filter((toast) => toast.id !== id));

export function toast(message: string) {
  const id = nextId++;
  // Repeating the same message would only stack copies of it.
  publish([...toasts.filter((t) => t.message !== message), { id, message }].slice(-3));
  setTimeout(() => dismissToast(id), 6000);
}

export const useToasts = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => toasts,
    () => NONE,
  );
