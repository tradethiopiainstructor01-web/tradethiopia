import { useEffect, useState } from 'react';
import axiosInstance from '../services/axiosInstance';

// Asks the server whether document files can be opened right now, while `enabled` is true.
// Until it knows, or if it cannot ask, files are treated as available.
export default function useFileStorageStatus(enabled = true) {
  const [status, setStatus] = useState({ available: true, reason: null });
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    axiosInstance.get('/storage-status')
      .then((res) => { if (!cancelled) setStatus(res.data || { available: true }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [enabled]);
  return status;
}
