// Sorts each "What's new" line into an area of the portal, from its words.
// First match wins; the order puts the most specific areas first.
export const AREAS = [
  { key: 'assistant', label: 'AI assistant', color: '#7C5CBF', test: /\bai\b|assistant|knowledge|gemini/i },
  { key: 'desktop', label: 'Desktop app', color: '#2B6CB0', test: /desktop|tray|popup|windows|ubuntu|notification centre/i },
  { key: 'students', label: 'Students & COC', color: '#B7791F', test: /\bcoc\b|student|tesbinn|registration|training|course/i },
  { key: 'it', label: 'IT workspace', color: '#2F855A', test: /\bit\b|task|sprint|project|side task|duties/i },
  { key: 'sales', label: 'Sales & customers', color: '#C05621', test: /sales|cold call|customer|follow-?up|commission|ecommerce|order/i },
  { key: 'hr', label: 'HR & finance', color: '#B83280', test: /payroll|attendance|leave|\bhr\b|finance|warning|employee/i },
  { key: 'portal', label: 'Portal', color: '#4A5568', test: /.*/ },
];

export const areaOf = (text) => AREAS.find((a) => a.test.test(text || '')) || AREAS[AREAS.length - 1];

// Release notes that might mention secrets are left out.
export const SECRETISH = /secret|password|passwd|token|api[ _-]?key|credential|\.env\b/i;

const SEEN_KEY = 'te-updates-seen';

// The changes this browser has already shown, to mark the rest "New for you".
// null on the very first visit (then nothing is marked).
export const loadSeen = () => {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? new Set(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
};

export const saveSeen = (texts) => {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(texts.slice(0, 300))); } catch { /* storage full or blocked */ }
};
