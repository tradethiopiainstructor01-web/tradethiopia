// Minimal GitHub REST client (free API; uses the org token stored in the vault).
const API = 'https://api.github.com';

class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const gh = async (token, method, path, body) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'tradethiopia-it-workspace',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const detail = data?.errors?.map((e) => e.message || e.code).filter(Boolean).join('; ');
    throw new GitHubError(`${data?.message || `GitHub error ${res.status}`}${detail ? ` (${detail})` : ''}`, res.status);
  }
  return data;
};

// Follow pagination up to `maxPages` pages of 100.
const ghAll = async (token, path, maxPages = 3) => {
  const sep = path.includes('?') ? '&' : '?';
  const all = [];
  for (let page = 1; page <= maxPages; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const batch = await gh(token, 'GET', `${path}${sep}per_page=100&page=${page}`);
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
};

module.exports = { gh, ghAll, GitHubError };
