'use client';

import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getActiveBanner } from '@/lib/api/banner';
import { STALE_TIME } from '@/lib/query-client';
import { queryKeys } from '@/lib/query-keys';

const BANNER_CHANNEL_NAME = 'pad-banner-changed';

export function broadcastBannerChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(BANNER_CHANNEL_NAME));
  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(BANNER_CHANNEL_NAME);
      channel.postMessage({ updatedAt: Date.now() });
      channel.close();
    }
  } catch {
    // Ignore storage/channel restrictions.
  }
}

export function useActiveBanner() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.activeBanner });
      void queryClient.invalidateQueries({ queryKey: ['beranda'] });
    };

    window.addEventListener(BANNER_CHANNEL_NAME, refresh);
    let channel: BroadcastChannel | null = null;
    try {
      if ('BroadcastChannel' in window) {
        channel = new BroadcastChannel(BANNER_CHANNEL_NAME);
        channel.onmessage = refresh;
      }
    } catch {
      channel = null;
    }

    return () => {
      window.removeEventListener(BANNER_CHANNEL_NAME, refresh);
      channel?.close();
    };
  }, [queryClient]);

  const query = useQuery({
    queryKey: queryKeys.activeBanner,
    queryFn: ({ signal }) => getActiveBanner(signal).then((response) => response.data),
    staleTime: STALE_TIME.DYNAMIC,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });

  return {
    activeBanner: query.data ?? null,
    isLoading: query.isLoading,
  };
}
