import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import socketService from '../services/socket.service';

export default function useDashboardLiveRefresh(
  refresh: () => void | Promise<void>,
  events: readonly string[] = []
) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const eventKey = events.join('|');

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    const refreshIfActive = () => {
      if (AppState.currentState !== 'active') return;
      void Promise.resolve(refreshRef.current()).catch((error) => {
        console.error('Unable to refresh live dashboard data', error);
      });
    };
    const eventNames = eventKey ? eventKey.split('|') : [];

    const startPolling = () => {
      if (interval) clearInterval(interval);
      interval = setInterval(refreshIfActive, 30000);
    };
    const stopPolling = () => {
      if (interval) clearInterval(interval);
      interval = null;
    };

    eventNames.forEach((event) => socketService.on(event, refreshIfActive));
    if (AppState.currentState === 'active') startPolling();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshIfActive();
        startPolling();
      } else {
        stopPolling();
      }
    });

    return () => {
      stopPolling();
      appStateSubscription.remove();
      eventNames.forEach((event) => socketService.off(event, refreshIfActive));
    };
  }, [eventKey]);
}
