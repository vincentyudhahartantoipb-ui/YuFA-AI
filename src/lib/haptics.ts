export type HapticStyle = 'light' | 'medium' | 'success' | 'warning';

export function triggerHaptic(enabled: boolean | undefined, style: HapticStyle = 'light'): void {
  if (enabled === false) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    switch (style) {
      case 'light':
        navigator.vibrate(10);
        break;
      case 'medium':
        navigator.vibrate(18);
        break;
      case 'success':
        navigator.vibrate([12, 35, 16]);
        break;
      case 'warning':
        navigator.vibrate([22, 40, 22]);
        break;
    }
  } catch {
    // Ignore unsupported environments
  }
}
