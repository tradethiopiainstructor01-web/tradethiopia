// Assistant state. It lives outside the pages, so the open chat survives
// moving between pages.
import { create } from 'zustand';
import { aiApi, streamChat } from './assistantApi';

const WIDTH_KEY = 'te-assistant-width';
const MODE_KEY = 'te-assistant-mode';
const CORNER_KEY = 'te-assistant-corner';
// How the assistant shows itself; each person picks one (kept on this device).
export const ASSISTANT_MODES = ['side', 'card', 'popup', 'page'];
const savedMode = () => (ASSISTANT_MODES.includes(localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : 'side');
const savedCorner = () => (localStorage.getItem(CORNER_KEY) === 'left' ? 'left' : 'right');
const LAST_CHAT_KEY = 'te-assistant-last-chat';
const MIN_W = 340;
const MAX_W = 760;

const savedWidth = () => {
  const n = Number(localStorage.getItem(WIDTH_KEY));
  return Number.isFinite(n) && n >= MIN_W && n <= MAX_W ? n : 400;
};

let localSeq = 0;
const localId = () => `local-${Date.now()}-${(localSeq += 1)}`;

const toLocal = (m) => ({
  id: m._id,
  serverId: m._id,
  role: m.role,
  text: m.text || '',
  steps: m.steps || [],
  links: m.links || [],
  status: m.status || 'complete',
  errorKind: m.errorKind || '',
  feedback: m.feedback || '',
  contextLabel: m.context?.label || null,
  actions: m.actions || [],
});

// Adds or replaces an action card in a list.
const upsert = (list, card) => {
  const rest = (list || []).filter((a) => a.id !== card.id);
  const idx = (list || []).findIndex((a) => a.id === card.id);
  if (idx < 0) return [...rest, card];
  const next = [...list];
  next[idx] = card;
  return next;
};

// Tells open portal pages that the assistant changed data, so they reload it.
const DATA_CHANGED = new Set(['done', 'partial', 'undone']);
export const announceChange = (card) => {
  if (DATA_CHANGED.has(card?.status)) window.dispatchEvent(new CustomEvent('te-data-changed', { detail: { tool: card.tool } }));
};

export const useAssistantStore = create((set, get) => ({
  // Panel
  panelOpen: false,
  width: savedWidth(),
  view: 'chat', // 'chat' | 'history'
  mode: savedMode(),
  corner: savedCorner(),
  setMode: (mode) => {
    if (!ASSISTANT_MODES.includes(mode)) return;
    localStorage.setItem(MODE_KEY, mode);
    set({ mode });
  },
  setCorner: (corner) => {
    const c = corner === 'left' ? 'left' : 'right';
    localStorage.setItem(CORNER_KEY, c);
    set({ corner: c });
  },
  setPanelOpen: (open) => set({ panelOpen: open, view: open ? get().view : 'chat' }),
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
  setView: (view) => set({ view }),
  setWidth: (w) => {
    const width = Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));
    localStorage.setItem(WIDTH_KEY, String(width));
    set({ width });
  },

  // Availability for this person
  status: null,
  statusError: false,
  loadStatus: async () => {
    try {
      const status = await aiApi.status();
      set({ status, statusError: false });
      return status;
    } catch {
      set({ statusError: true });
      return null;
    }
  },

  // Page awareness: pages publish what record is open; the chip can switch it off.
  pageRecord: null,
  contextOff: false,
  lastSelection: '',
  setPageRecord: (record) => set({ pageRecord: record, contextOff: false }),
  clearPageRecord: (id) => set((s) => (s.pageRecord && (!id || s.pageRecord.id === id) ? { pageRecord: null } : {})),
  setContextOff: (off) => set({ contextOff: off }),
  setLastSelection: (text) => set({ lastSelection: text }),

  // Current chat
  conversationId: null,
  title: '',
  messages: [],
  loadingChat: false,
  streaming: false,
  statusLine: '',
  allowance: null,
  controller: null,

  newChat: () => {
    get().stop();
    localStorage.removeItem(LAST_CHAT_KEY);
    set({ conversationId: null, title: '', messages: [], statusLine: '', view: 'chat' });
  },

  openChat: async (id) => {
    if (!id) return;
    get().stop();
    set({ loadingChat: true, view: 'chat', conversationId: id });
    try {
      const data = await aiApi.messages(id);
      localStorage.setItem(LAST_CHAT_KEY, id);
      set({ conversationId: id, title: data.conversation.title, messages: data.messages.map(toLocal), loadingChat: false });
    } catch {
      localStorage.removeItem(LAST_CHAT_KEY);
      set({ conversationId: null, title: '', messages: [], loadingChat: false });
    }
  },

  // Re-open the last chat after a page refresh.
  restoreLastChat: async () => {
    const id = localStorage.getItem(LAST_CHAT_KEY);
    if (id && !get().conversationId && !get().messages.length) await get().openChat(id);
  },

  stop: () => {
    const { controller } = get();
    if (controller) controller.abort();
  },

  /**
   * Sends a message. `replaceFrom` (a user message id) re-runs from that
   * message: used by Retry and by Edit and resend.
   */
  send: async (text, { context, replaceFrom } = {}) => {
    const clean = String(text || '').trim();
    if (!clean || get().streaming) return;
    let messages = get().messages;
    if (replaceFrom) {
      const idx = messages.findIndex((m) => m.serverId === replaceFrom);
      if (idx >= 0) messages = messages.slice(0, idx);
    }
    const userMsg = { id: localId(), role: 'user', text: clean, steps: [], status: 'complete', contextLabel: context?.label || null };
    const reply = { id: localId(), role: 'assistant', text: '', steps: [], links: [], actions: [], status: 'streaming', feedback: '' };
    const controller = new AbortController();
    set({ messages: [...messages, userMsg, reply], streaming: true, statusLine: '', controller });

    const patchReply = (fn) => set((s) => ({ messages: s.messages.map((m) => (m.id === reply.id ? { ...m, ...fn(m) } : m)) }));
    const patchUser = (fn) => set((s) => ({ messages: s.messages.map((m) => (m.id === userMsg.id ? { ...m, ...fn(m) } : m)) }));

    const result = await streamChat(
      { conversationId: get().conversationId || undefined, text: clean, context: context?.payload || undefined, replaceFromMessageId: replaceFrom || undefined },
      {
        signal: controller.signal,
        onEvent: (type, data) => {
          if (type === 'meta') {
            localStorage.setItem(LAST_CHAT_KEY, data.conversationId);
            set({ conversationId: data.conversationId, title: data.title });
            patchUser(() => ({ serverId: data.userMessageId, contextLabel: data.context || userMsg.contextLabel }));
          } else if (type === 'text') {
            set({ statusLine: '' });
            patchReply((m) => ({ text: m.text + data.delta }));
          } else if (type === 'step') {
            patchReply((m) => {
              const steps = [...m.steps];
              steps[data.index] = { tool: data.tool, label: data.label, status: data.status, note: data.note };
              return { steps };
            });
          } else if (type === 'status') {
            set({ statusLine: data.message });
          } else if (type === 'action') {
            patchReply((m) => ({ actions: upsert(m.actions, data) }));
            announceChange(data);
          } else if (type === 'done') {
            patchReply((m) => ({
              serverId: data.messageId, id: data.messageId || m.id, links: data.links || [],
              status: data.stopped ? 'stopped' : 'complete',
            }));
            if (data.allowance) set({ allowance: data.allowance });
          } else if (type === 'error') {
            patchReply((m) => ({
              serverId: data.messageId, id: data.messageId || m.id, status: 'error', errorKind: data.kind,
              text: m.text ? m.text : data.message, errorText: m.text ? data.message : '', resetAt: data.resetAt,
            }));
            if (data.early) patchUser(() => ({ unsent: true }));
          }
        },
      },
    );
    if (result?.stopped) patchReply((m) => ({ status: m.status === 'streaming' ? 'stopped' : m.status }));
    set((s) => ({
      streaming: false, controller: null, statusLine: '',
      messages: s.messages.map((m) => (m.id === reply.id && m.status === 'streaming' ? { ...m, status: 'complete' } : m)),
    }));
    if (get().view === 'history' || get().historyLoaded) get().loadHistory(get().historyQuery);
    get().loadStatus();
  },

  // An action card changed (confirmed, edited, cancelled, undone).
  updateAction: (card) => {
    set((s) => ({
      messages: s.messages.map((m) => (m.actions?.some((a) => a.id === card.id) ? { ...m, actions: upsert(m.actions, card) } : m)),
    }));
    announceChange(card);
  },

  setFeedback: async (message, value) => {
    if (!message.serverId) return;
    const next = message.feedback === value ? '' : value;
    set((s) => ({ messages: s.messages.map((m) => (m.id === message.id ? { ...m, feedback: next } : m)) }));
    try { await aiApi.feedback(message.serverId, next); } catch { /* not critical */ }
  },

  // History
  history: [],
  historyQuery: '',
  historyLoaded: false,
  historyLoading: false,
  loadHistory: async (q = '') => {
    set({ historyLoading: true, historyQuery: q });
    try {
      const history = await aiApi.conversations(q);
      if (get().historyQuery === q) set({ history, historyLoaded: true });
    } finally {
      set({ historyLoading: false });
    }
  },
  renameChat: async (id, title) => {
    const updated = await aiApi.updateConversation(id, { title });
    set((s) => ({
      history: s.history.map((c) => (c._id === id ? { ...c, title: updated.title } : c)),
      title: s.conversationId === id ? updated.title : s.title,
    }));
  },
  pinChat: async (id, pinned) => {
    await aiApi.updateConversation(id, { pinned });
    await get().loadHistory(get().historyQuery);
  },
  deleteChat: async (id) => {
    await aiApi.deleteConversation(id);
    if (get().conversationId === id) get().newChat();
    set((s) => ({ history: s.history.filter((c) => c._id !== id) }));
  },
}));

export const ASSISTANT_LIMITS = { MIN_W, MAX_W };
