const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/$/, '');
const KEY = 'expense_auth';
let memAuth = null;
let onUnauth = null;

export const setUnauthorizedHandler = (fn) => { onUnauth = fn; };
export function getAuth() {
  if (memAuth) return memAuth;
  try { memAuth = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { memAuth = null; }
  return memAuth;
}
export function setAuth(auth) {
  memAuth = auth;
  if (auth) sessionStorage.setItem(KEY, JSON.stringify(auth));
  else sessionStorage.removeItem(KEY);
}
export const clearAuth = () => setAuth(null);

function parseError(data, status) {
  const fields = {};
  const list = Array.isArray(data?.errors) ? data.errors : Array.isArray(data?.fieldErrors) ? data.fieldErrors : Array.isArray(data?.violations) ? data.violations : null;
  if (list) list.forEach((e) => { fields[e.field || e.propertyPath || e.path || 'form'] = e.message || e.defaultMessage || String(e); });
  else if (data?.errors && typeof data.errors === 'object') Object.entries(data.errors).forEach(([k, v]) => { fields[k] = Array.isArray(v) ? v.join(', ') : String(v); });
  else if (data?.fieldErrors && typeof data.fieldErrors === 'object') Object.entries(data.fieldErrors).forEach(([k, v]) => { fields[k] = String(v); });
  const message = data?.detail || data?.message || data?.title || data?.error ||
    (Object.keys(fields).length ? 'Please fix the highlighted errors.' : `Request failed (${status})`);
  return { status, message, fields };
}

async function req(path, { method = 'GET', body, auth = true } = {}) {
  const headers = body !== undefined ? { 'Content-Type': 'application/json' } : {};
  const token = auth ? getAuth()?.token : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.status === 401 && auth) { clearAuth(); onUnauth?.(); }
  if (!res.ok) throw parseError(data, res.status);
  return data;
}

export const api = {
  login: (email, password) => req('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  listExpenses: (status) => req(status ? `/api/expenses?status=${encodeURIComponent(status)}` : '/api/expenses'),
  createExpense: (body) => req('/api/expenses', { method: 'POST', body }),
  decideExpense: (id, action, comment) => req(`/api/expenses/${id}/${action}`, { method: 'POST', body: { comment } }),
  getAuditTrail: (id) => req(`/api/expenses/${id}/audit`),
};
