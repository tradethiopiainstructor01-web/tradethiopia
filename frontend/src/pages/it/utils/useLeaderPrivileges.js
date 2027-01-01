// The Team Leader's privileges, as set by the IT Manager. The last answer is kept on this
// computer, so the right buttons show at once and while offline. The server always checks again.
import { useCallback, useEffect, useState } from 'react';
import axiosInstance from '../../../services/axiosInstance';
import { LEADER_DEFAULTS } from './leaderRules';

const KEPT = 'tt-it-leader-privileges';
const readKept = () => {
  try { return { ...LEADER_DEFAULTS, ...JSON.parse(localStorage.getItem(KEPT) || '{}') }; } catch { return LEADER_DEFAULTS; }
};

export const fetchLeaderPrivileges = async () => (await axiosInstance.get('/portal-settings/it-leader')).data.data;
export const saveLeaderPrivileges = async (privileges) => (await axiosInstance.put('/portal-settings/it-leader', { privileges })).data.data;

export const useLeaderPrivileges = (isLeader) => {
  const [privileges, setPrivileges] = useState(readKept);
  const load = useCallback(async () => {
    try {
      const data = await fetchLeaderPrivileges();
      if (!data?.privileges) return;
      const next = { ...LEADER_DEFAULTS, ...data.privileges };
      const text = JSON.stringify(next);
      try { localStorage.setItem(KEPT, text); } catch { /* storage is full or off */ }
      setPrivileges((was) => (JSON.stringify(was) === text ? was : next));
    } catch { /* offline: keep the last known answer */ }
  }, []);
  useEffect(() => {
    if (!isLeader) return undefined;
    load();
    window.addEventListener('focus', load);
    const timer = setInterval(() => { if (!document.hidden) load(); }, 5 * 60 * 1000);
    return () => { window.removeEventListener('focus', load); clearInterval(timer); };
  }, [isLeader, load]);
  return privileges;
};
