import { Vibration, Platform } from 'react-native';

export type HapticStyle = 'tap' | 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';

export const triggerHaptic = (style: HapticStyle = 'light'): void => {
  try {
    if (Platform.OS === 'web') return;
    const ms = style === 'heavy' || style === 'error' ? 28 : style === 'success' || style === 'medium' ? 18 : 10;
    Vibration.vibrate(ms);
  } catch {
    // Ignore on unsupported devices
  }
};
