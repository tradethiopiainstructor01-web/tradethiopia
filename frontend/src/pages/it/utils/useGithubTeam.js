import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useUserStore } from '../../../store/user';

// One shared copy of the team's GitHub activity for every card on the page,
// refreshed at most every few minutes (the server caches GitHub for 10).
let shared = { data: null, at: 0, promise: null };
const listeners = new Set();
const TTL = 3 * 60 * 1000;

const load = (token, force = false) => {
  if (!token) return Promise.resolve(null);
  if (!force && shared.data && Date.now() - shared.at < TTL) return Promise.resolve(shared.data);
  if (shared.promise && !force) return shared.promise;
  shared.promise = axios.get(`${import.meta.env.VITE_API_URL}/api/it-projects/github/team-stats${force ? '?refresh=1' : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
    .then(({ data }) => {
      const d = data?.data;
      // Only accept the expected shape; anything else counts as "not connected".
      const clean = d && typeof d === 'object' && Array.isArray(d.people) ? d : { connected: false, people: [], repos: [] };
      shared = { data: clean, at: Date.now(), promise: null };
      listeners.forEach((fn) => fn(shared.data));
      return shared.data;
    })
    .catch(() => {
      shared.promise = null;
      return shared.data;
    });
  return shared.promise;
};

const key = (v) => String(v || '').trim().toLowerCase();

export const useGithubTeam = () => {
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const [data, setData] = useState(shared.data);

  useEffect(() => {
    listeners.add(setData);
    load(token).then((d) => d && setData(d));
    return () => listeners.delete(setData);
  }, [token]);

  const reload = useCallback((force = true) => load(token, force), [token]);

  // Find a person's record by user id first, then by display name.
  const statsFor = useCallback((user) => {
    if (!Array.isArray(data?.people) || !user) return null;
    const id = String(user._id || '');
    const name = key(user.fullName || user.name || user.username || user.email);
    return data.people.find((p) => (p.userId && String(p.userId) === id)) || data.people.find((p) => key(p.name) === name) || null;
  }, [data]);

  const saveLogin = useCallback(async (user, login) => {
    const { data: res } = await axios.put(
      `${import.meta.env.VITE_API_URL}/api/it-projects/github/identities/user/${user._id}`,
      { login },
      { headers: { Authorization: `Bearer ${token}` } },
    );
    await load(token, true);
    return res?.data || null;
  }, [token]);

  return { data, connected: Boolean(data?.connected), statsFor, saveLogin, reload };
};
