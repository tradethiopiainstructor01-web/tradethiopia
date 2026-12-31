// Talks to /api/ai. Chat answers stream as Server-Sent Events over a POST.
import axiosInstance from '../services/axiosInstance';
import { getAuthItem } from '../utils/authStorage';

const base = () => String(axiosInstance.defaults.baseURL || '/api').replace(/\/+$/, '');

export const aiApi = {
  status: () => axiosInstance.get('/ai/status').then((r) => r.data.data),
  conversations: (q) => axiosInstance.get('/ai/conversations', { params: q ? { q } : {} }).then((r) => r.data.data),
  messages: (id) => axiosInstance.get(`/ai/conversations/${id}/messages`).then((r) => r.data.data),
  updateConversation: (id, patch) => axiosInstance.patch(`/ai/conversations/${id}`, patch).then((r) => r.data.data),
  deleteConversation: (id) => axiosInstance.delete(`/ai/conversations/${id}`),
  feedback: (messageId, value) => axiosInstance.post(`/ai/messages/${messageId}/feedback`, { value }),
  action: (id) => axiosInstance.get(`/ai/actions/${id}`).then((r) => r.data.data),
  confirmAction: (id, body) => axiosInstance.post(`/ai/actions/${id}/confirm`, body).then((r) => r.data.data),
  cancelAction: (id) => axiosInstance.post(`/ai/actions/${id}/cancel`).then((r) => r.data.data),
  editAction: (id, changes) => axiosInstance.post(`/ai/actions/${id}/edit`, { changes }).then((r) => r.data.data),
  undoAction: (id) => axiosInstance.post(`/ai/actions/${id}/undo`).then((r) => r.data.data),
  admin: {
    settings: () => axiosInstance.get('/ai/admin/settings').then((r) => r.data.data),
    saveSettings: (patch) => axiosInstance.put('/ai/admin/settings', patch).then((r) => r.data.data),
    accessPreview: (draft) => axiosInstance.post('/ai/admin/access-preview', draft).then((r) => r.data.data),
    setKey: (body) => axiosInstance.put('/ai/admin/key', body).then((r) => r.data),
    updateKey: (body) => axiosInstance.patch('/ai/admin/key', body).then((r) => r.data.data),
    testKey: () => axiosInstance.post('/ai/admin/key/test').then((r) => r.data.data),
    models: () => axiosInstance.get('/ai/admin/models').then((r) => r.data.data),
    removeKey: () => axiosInstance.delete('/ai/admin/key').then((r) => r.data.data),
    knowledge: () => axiosInstance.get('/ai/admin/knowledge').then((r) => r.data.data),
    createArticle: (a) => axiosInstance.post('/ai/admin/knowledge', a).then((r) => r.data.data),
    updateArticle: (id, a) => axiosInstance.put(`/ai/admin/knowledge/${id}`, a).then((r) => r.data.data),
    deleteArticle: (id) => axiosInstance.delete(`/ai/admin/knowledge/${id}`),
    guideStatus: () => axiosInstance.get('/ai/admin/knowledge/sync').then((r) => r.data.data),
    syncGuide: () => axiosInstance.post('/ai/admin/knowledge/sync').then((r) => r.data),
    usage: (days) => axiosInstance.get('/ai/admin/usage', { params: { days } }).then((r) => r.data.data),
    actions: (params) => axiosInstance.get('/ai/admin/actions', { params }).then((r) => r.data.data),
    chats: (params) => axiosInstance.get('/ai/admin/chats', { params }).then((r) => r.data.data),
    chat: (id) => axiosInstance.get(`/ai/admin/chats/${id}`).then((r) => r.data.data),
    storage: () => axiosInstance.get('/ai/admin/storage').then((r) => r.data.data),
    cleanup: () => axiosInstance.post('/ai/admin/storage/cleanup').then((r) => r.data.data),
  },
};

export const errorMessage = (error, fallback = 'Something went wrong. Please try again.') => (
  error?.response?.data?.message || fallback
);

// Streams one chat turn. Calls onEvent(type, data) for meta, step, text, status, action, done, error.
export async function streamChat(body, { signal, onEvent }) {
  const token = getAuthItem('userToken');
  let res;
  try {
    res = await fetch(`${base()}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') return { stopped: true };
    onEvent('error', { kind: 'offline', message: 'You seem to be offline, or the portal cannot be reached. Your message was not sent.' });
    return { failed: true };
  }
  if (!res.ok || !String(res.headers.get('content-type') || '').includes('text/event-stream')) {
    let data = {};
    try { data = await res.json(); } catch { /* not JSON */ }
    onEvent('error', { kind: data.kind || `http_${res.status}`, message: data.message || 'The assistant could not answer. Please try again.', resetAt: data.resetAt, early: true });
    return { failed: true };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf('\n\n')) >= 0) {
        const chunk = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        let event = 'message';
        const data = [];
        for (const line of chunk.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
        }
        if (!data.length) continue;
        try { onEvent(event, JSON.parse(data.join('\n'))); } catch { /* ignore a bad frame */ }
      }
    }
  } catch (error) {
    if (error?.name === 'AbortError') return { stopped: true };
    onEvent('error', { kind: 'connection', message: 'The connection dropped. Whatever was answered is saved in this chat.' });
    return { failed: true };
  }
  return { ok: true };
}
