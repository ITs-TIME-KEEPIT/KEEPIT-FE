import { useCallback } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { API_DEMO_MODE } from '../constants/demoMode';

export const serverNotifications = !API_DEMO_MODE;
export const androidNotifications = Platform.OS === 'android' && serverNotifications;
const listeners = new Set<() => void>();
export function refreshNotifications() {
  listeners.forEach((fn) => fn());
}

// Refresh only the visible screen, including after a background notification.
export function useNotificationRefresh(load: () => void) {
  useFocusEffect(
    useCallback(() => {
      load();
      if (!serverNotifications) return;
      listeners.add(load);
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') load();
      });
      return () => {
        listeners.delete(load);
        subscription.remove();
      };
    }, [load]),
  );
}
