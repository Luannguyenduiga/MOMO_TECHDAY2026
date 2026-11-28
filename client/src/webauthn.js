import { startAuthentication } from '@simplewebauthn/browser';
import { authed } from './api.js';

// Trình duyệt có hỗ trợ passkey / Face ID không
export function canUseFaceId() {
  return typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined';
}

// Xác thực Face ID / vân tay cho một hành động (purpose: vault_deposit | vault_release).
// Trả về webauthnToken (hiệu lực 2 phút, dùng một lần), giống như xác thực bằng PIN.
export async function faceIdToken(purpose) {
  const optionsJSON = await authed('/webauthn/authenticate/options', {
    method: 'POST',
    body: JSON.stringify({ purpose }),
  });
  const response = await startAuthentication({ optionsJSON });
  const { webauthnToken } = await authed('/webauthn/authenticate/verify', {
    method: 'POST',
    body: JSON.stringify({ purpose, response }),
  });
  return webauthnToken;
}
