const crypto = require('crypto');

// AES-256-GCM for secrets at rest (project env values, the GitHub token).
// Key: IT_VAULT_KEY from backend/.env (recommended). Falls back to a key
// derived from JWT_SECRET so the feature works out of the box, with a warning.
let warned = false;
const getKey = () => {
  const raw = process.env.IT_VAULT_KEY || '';
  if (raw) return crypto.createHash('sha256').update(raw).digest();
  if (!warned) {
    console.warn('[itVault] IT_VAULT_KEY is not set; deriving the vault key from JWT_SECRET. Set IT_VAULT_KEY in backend/.env.');
    warned = true;
  }
  if (!process.env.JWT_SECRET) throw new Error('No IT_VAULT_KEY or JWT_SECRET configured for encryption');
  return crypto.createHash('sha256').update(`it-vault:${process.env.JWT_SECRET}`).digest();
};

const encrypt = (plain) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${data.toString('base64')}`;
};

const decrypt = (payload) => {
  if (!payload) return '';
  const [version, ivB64, tagB64, dataB64] = String(payload).split(':');
  if (version !== 'v1') throw new Error('Unknown vault payload version');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
};

// A short, one-way name for the current key, so data sealed by one server's key
// can be told apart from another's (servers that share the database may differ).
const keyFingerprint = () => crypto.createHash('sha256').update('it-vault-fp:').update(getKey()).digest('hex').slice(0, 16);

module.exports = { encrypt, decrypt, keyFingerprint };
