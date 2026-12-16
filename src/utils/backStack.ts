import { useEffect, useRef } from 'react';

type BackEntry = {
  id: symbol;
  handler: () => boolean;
};

const stack: BackEntry[] = [];

/**
 * Invoke the topmost registered hardware-back handler (LIFO).
 * Returns true if a screen/modal/sheet consumed the back press.
 */
export function runTopBackHandler(): boolean {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    try {
      if (stack[i].handler()) {
        return true;
      }
    } catch {
      // ignore handler errors
    }
  }
  return false;
}

/**
 * Register a hardware-back handler while `active` is true.
 * Automatically unregisters on unmount or when `active` becomes false.
 */
export function useHardwareBack(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const id = Symbol('back');
    const entry: BackEntry = {
      id,
      handler: () => {
        onBackRef.current();
        return true;
      },
    };
    stack.push(entry);
    return () => {
      const idx = stack.findIndex((e) => e.id === id);
      if (idx !== -1) stack.splice(idx, 1);
    };
  }, [active]);
}
