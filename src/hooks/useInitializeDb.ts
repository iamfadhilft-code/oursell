import { useEffect, useState } from 'react';
import { seedInitialData } from '@/db/posDb';

const SEED_FLAG_KEY = 'oursell_seed_done_v4';

export function useInitializeDb() {
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    try {
      // Check localStorage first so new tabs never stall on splash re-seeding
      if (
        localStorage.getItem(SEED_FLAG_KEY) === '1' ||
        sessionStorage.getItem(SEED_FLAG_KEY) === '1'
      ) {
        setIsReady(true);
        return;
      }
    } catch {}
    seedInitialData()
      .then(() => {
        try {
          localStorage.setItem(SEED_FLAG_KEY, '1');
        } catch {}
        if (mounted) setIsReady(true);
      })
      .catch((err) => {
        console.error('Failed to initialize app:', err);
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Initialization error');
          setIsReady(true); // Allow continuing anyway
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  return { isReady, error };
}
