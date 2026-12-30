import { useEffect, useState } from 'react';
import axios from 'axios';
import { getColumnForTask, isCompletedTask } from './itProject';
import { getUserAliases } from './itTeamMetrics';

const URL_ = () => `${import.meta.env.VITE_API_URL}/api/it/presence`;
const EVERY = 45 * 1000;
const lower = (v) => String(v || '').trim().toLowerCase();

const send = (token, body = {}) => axios.post(URL_(), body, { headers: { Authorization: `Bearer ${token}` } });

/** Says "I am here" while the workspace is open. Leads get [{ user, online, lastSeenAt }]; null until known. */
export const usePresence = (token) => {
  const [team, setTeam] = useState(null);
  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    // After a failure the old answer would be wrong, so show nothing instead.
    const tick = () => send(token).then((r) => { if (active) setTeam(r.data?.data || []); }).catch(() => { if (active) setTeam(null); });
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    tick();
    const timer = setInterval(tick, EVERY);
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [token]);
  return team;
};

export const reportLogout = (token) => { if (token) send(token, { loggedOut: true }).catch(() => {}); };

export const markTaskSeen = (id, token) => axios
  .post(`${import.meta.env.VITE_API_URL}/api/it/${id}/seen`, {}, { headers: { Authorization: `Bearer ${token}` } })
  .then((r) => r.data?.data);

/** When `name` first opened the task: a date, or null. */
export const seenAt = (task = {}, name = '') => (task.seenBy || []).find((s) => lower(s.name) === lower(name))?.at || null;

/** Tasks given to this person that they have neither opened nor started. */
export const unopenedTasks = (tasks = [], user = {}) => {
  const aliases = getUserAliases(user);
  return tasks.filter((t) => !isCompletedTask(t) && getColumnForTask(t) === 'todo' && !t.startedAt
    && (t.assignedTo || []).some((n) => aliases.includes(lower(n)))
    && !(t.seenBy || []).some((s) => String(s.user) === String(user._id)));
};
