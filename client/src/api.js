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

// ---- Phiên đăng nhập -------------------------------------------------------
// Token đăng nhập được lưu trong sessionStorage (chỉ là tiện cho trình duyệt).
// Chưa đăng nhập thì dùng phiên dùng thử (/auth/demo), gọi một lần rồi tái sử dụng.
const SESSION_KEY = 'khoanda.session';

function readStoredSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null');
  } catch {
    return null;
  }
}

function writeStoredSession(value) {
  try {
    if (value) sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // sessionStorage có thể bị chặn: vẫn chạy được, chỉ không nhớ sau khi tải lại
  }
}

let loggedIn = readStoredSession();

export function setSession(data) {
  loggedIn = data;
  writeStoredSession(data);
}

export function clearSession() {
  loggedIn = null;
  demoPromise = null;
  writeStoredSession(null);
}

export function isLoggedIn() {
  return Boolean(loggedIn?.accessToken);
}

let demoPromise = null;
export function getDemoSession() {
  if (!demoPromise) {
    demoPromise = api('/auth/demo', { method: 'POST' }).catch((err) => {
      demoPromise = null; // cho phép thử lại lần sau
      throw err;
    });
  }
  return demoPromise;
}

export async function authed(path, opts) {
  const session = loggedIn ?? (await getDemoSession());
  return api(path, { ...opts, token: session.accessToken });
}

export const login = (email, password) =>
  api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }).then((data) => {
    setSession(data);
    return data;
  });

export const register = (name, email, password) =>
  api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  }).then((data) => {
    setSession(data);
    return data;
  });

export const logout = () => clearSession();

export const getNotifications = () => authed('/notifications');
export const markNotificationRead = (id) => authed(`/notifications/${id}/read`, { method: 'POST' });

// Face ID: options/verify là JSON của @simplewebauthn/browser
export const getRegisterOptions = () => authed('/webauthn/register/options', { method: 'POST' });
export const verifyRegistration = (response) =>
  authed('/webauthn/register/verify', { method: 'POST', body: JSON.stringify({ response }) });

export const getWallet = () => authed('/wallet');
// Nạp tiền: tạo đơn + mã QR → (giả lập hoặc webhook SePay) xác nhận → cộng ví
export const createTopup = (amount) =>
  authed('/wallet/topup', { method: 'POST', body: JSON.stringify({ amount }) });
export const getTopup = (id) => authed(`/wallet/topup/${id}`);
export const cancelTopup = (id) => authed(`/wallet/topup/${id}/cancel`, { method: 'POST' });
export const simulateTopupPaid = (id, bank) =>
  authed(`/wallet/topup/${id}/simulate-paid`, { method: 'POST', body: JSON.stringify({ bank }) });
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
export const getBudget = (month) =>
  authed(`/insights/budget${month ? `?month=${month}` : ''}`);
// monthlyBudget: số nguyên đồng; 0 = bỏ ngân sách
export const setBudget = (monthlyBudget) =>
  authed('/insights/budget', { method: 'PATCH', body: JSON.stringify({ monthlyBudget }) });
export const updateTransactionCategory = (id, category) =>
  authed(`/transactions/${id}/category`, {
    method: 'PATCH',
    body: JSON.stringify({ category }),
  });

export const lookupInternalAccount = (account) =>
  authed(`/accounts/lookup?account=${encodeURIComponent(account)}`);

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
// currentPin: bắt buộc khi đã có PIN (đổi PIN)
export const setPin = (pin, currentPin) =>
  post('/auth/pin/set', currentPin ? { pin, currentPin } : { pin });
export const verifyPin = (pin, purpose) => post('/auth/pin/verify', { pin, purpose });
