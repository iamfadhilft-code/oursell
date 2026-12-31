import { useEffect, useState } from 'react';
import { seedInitialData } from '@/db/posDb';

export function useInitializeDb() {
  const [isReady, setIsReady] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        return sessionStorage.getItem('oursell_seed_done_v4') === '1';
      } catch {
        return false;
      }
    }
    return false;
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    seedInitialData()
      .then(() => {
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
