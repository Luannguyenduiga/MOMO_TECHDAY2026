const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api';

export async function api(path, { token, headers, ...opts } = {}) {
  const isForm = opts.body instanceof FormData; // multipart: để trình duyệt tự đặt Content-Type
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(data?.error?.message ?? res.statusText), {
      code: data?.error?.code,
      status: res.status,
    });
  }
  return data;
}

// Phiên dùng thử: gọi /auth/demo một lần, dùng lại token cho các request sau.
let sessionPromise = null;
export function getDemoSession() {
  if (!sessionPromise) {
    sessionPromise = api('/auth/demo', { method: 'POST' }).catch((err) => {
      sessionPromise = null; // cho phép thử lại lần sau
      throw err;
    });
  }
  return sessionPromise;
}

export async function authed(path, opts) {
  const { accessToken } = await getDemoSession();
  return api(path, { ...opts, token: accessToken });
}

export const getWallet = () => authed('/wallet');
export const getTransactions = (month) =>
  authed(`/transactions${month ? `?month=${month}` : ''}`);

export const chatAssistant = (message, history = []) =>
  authed('/assistant/chat', {
    method: 'POST',
    body: JSON.stringify({ message, history }),
  });

// FormData gồm: image (File), kind (invitation | payment_page | transaction_history)
export const uploadQuickCheck = (form) =>
  authed('/quick-check', { method: 'POST', body: form });

const post = (path, body) => authed(path, { method: 'POST', body: JSON.stringify(body) });

export const getMe = () => authed('/me');
export const getMonthlyInsights = (month) =>
  authed(`/insights/monthly${month ? `?month=${month}` : ''}`);
export const updateTransactionCategory = (id, category) =>
  authed(`/transactions/${id}/category`, {
    method: 'PATCH',
    body: JSON.stringify({ category }),
  });

// recipient: { account, bank, name }; trả về RiskResult kèm checkId (hiệu lực 10 phút)
export const checkTransfer = (payload) => post('/transfers/check', payload);
// action: send | vault | cancel. vault cần holdHours + webauthnToken
export const actOnTransfer = (payload) => post('/transfers', payload);

export const checkLink = (url) => post('/link-check', { url });

// Công khai, không cần đăng nhập
export const getScamGuide = () => api('/help/scam-guide');
export const createReport = (payload) => post('/reports', payload);

export const getVault = () => authed('/vault');
export const depositVault = (payload) => post('/vault/deposit', payload);
export const releaseVault = (id, payload) => post(`/vault/${id}/release`, payload);

// PIN 6 số dùng thay Face ID. purpose: vault_deposit | vault_release
export const setPin = (pin) => post('/auth/pin/set', { pin });
export const verifyPin = (pin, purpose) => post('/auth/pin/verify', { pin, purpose });
