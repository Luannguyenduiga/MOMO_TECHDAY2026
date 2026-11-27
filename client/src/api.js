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
