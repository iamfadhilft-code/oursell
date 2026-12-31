import { useEffect, useState } from 'react';
import { seedInitialData } from '@/db/posDb';

export function useInitializeDb() {
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    try {
      if (sessionStorage.getItem('oursell_seed_done_v4') === '1') {
        setIsReady(true);
        return;
      }
    } catch {}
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
