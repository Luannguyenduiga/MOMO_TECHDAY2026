import { lookup } from 'dns/promises';
import { isIP } from 'net';

/**
 * Mở link người dùng dán để lấy chữ (docs: "Backend tự mở trang, timeout ngắn, chỉ lấy chữ").
 * Chống SSRF: chỉ http/https, cổng 80/443, từ chối IP nội bộ (kiểm lại sau mỗi lần chuyển hướng).
 * Lưu ý: vẫn còn khe DNS rebinding giữa lúc kiểm và lúc kết nối; chấp nhận cho phạm vi demo.
 */
export const FETCH_TIMEOUT_MS = 2500;
export const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 2;
export const MAX_TEXT_CHARS = 4000;

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return (
    v6 === '::' ||
    v6 === '::1' ||
    v6.startsWith('fc') ||
    v6.startsWith('fd') ||
    v6.startsWith('fe80') ||
    v6.startsWith('ff')
  );
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('invalid url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new Error('protocol');
  if (url.username || url.password) throw new Error('credentials in url');
  if (url.port && url.port !== '80' && url.port !== '443')
    throw new Error('port');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host)
    ? [{ address: host }]
    : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new Error('private address');
  }
  return url;
}

/** Trả chữ của trang (đã bỏ thẻ HTML), hoặc null nếu không mở được. Không ném lỗi. */
export async function fetchPageText(raw: string): Promise<string | null> {
  try {
    let url = await assertPublicUrl(raw);
    const deadline = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      const res = await fetch(url, {
        redirect: 'manual',
        signal: deadline,
        headers: {
          'User-Agent': 'KhoanDa-QuickCheck/1.0',
          Accept: 'text/html,text/plain',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        url = await assertPublicUrl(new URL(loc, url).toString());
        continue;
      }
      if (!res.ok || !res.body) return null;
      const type = res.headers.get('content-type') ?? '';
      if (!/text\/html|text\/plain/.test(type)) return null;
      return htmlToText(await readLimited(res.body, MAX_BYTES));
    }
    return null;
  } catch {
    return null;
  }
}

async function readLimited(
  body: ReadableStream<Uint8Array>,
  max: number,
): Promise<string> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).subarray(0, max).toString('utf8');
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT_CHARS);
}
