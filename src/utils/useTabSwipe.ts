import { useEffect, useRef } from 'react';
import { PanResponder, GestureResponderEvent, PanResponderGestureState } from 'react-native';

let rootSwipeLockCount = 0;

/** Returns true while a detail screen or sub-screen is open and owns horizontal swipes. */
export function isRootTabSwipeLocked(): boolean {
  return rootSwipeLockCount > 0;
}

/** Lock root bottom-bar tab swiping while `locked` is true (e.g. inside detail screens). */
export function useLockRootTabSwipe(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    rootSwipeLockCount += 1;
    return () => {
      rootSwipeLockCount = Math.max(0, rootSwipeLockCount - 1);
    };
  }, [locked]);
}

/**
 * Conflict-free bidirectional horizontal swipe gesture hook for switching between tabs.
 * Handles both onPanResponderRelease and onPanResponderTerminate so Left<->Right
 * swipes work reliably in both directions on Android.
 */
export function useTabSwipe<T extends string>(
  tabs: readonly T[],
  activeTab: T,
  onChangeTab: (tab: T) => void,
  disabled = false
) {
  const stateRef = useRef({ tabs, activeTab, onChangeTab, disabled });
  stateRef.current = { tabs, activeTab, onChangeTab, disabled };

  const lastHandledAtRef = useRef(0);

  const handleFinish = (_evt: GestureResponderEvent, g: PanResponderGestureState) => {
    const now = Date.now();
    if (now - lastHandledAtRef.current < 220) return;

    const { tabs: list, activeTab: cur, onChangeTab: cb, disabled: isDisabled } = stateRef.current;
    if (isDisabled) return;

    const isHorizontal = Math.abs(g.dx) > Math.abs(g.dy) * 1.4;
    if (!isHorizontal) return;
    if (Math.abs(g.dx) < 35 && Math.abs(g.vx) < 0.25) return;

    const idx = list.indexOf(cur);
    if (idx === -1) return;
    const nextIdx = g.dx < 0 ? idx + 1 : idx - 1;
    if (nextIdx >= 0 && nextIdx < list.length) {
      lastHandledAtRef.current = now;
      cb(list[nextIdx]);
    }
  };

  return useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_evt, g) => {
        if (stateRef.current.disabled) return false;
        return Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5;
      },
      onMoveShouldSetPanResponder: (_evt, g) => {
        if (stateRef.current.disabled) return false;
        return Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: handleFinish,
      onPanResponderTerminate: handleFinish,
    })
  ).current.panHandlers;
}
