import { Injectable } from '@nestjs/common';
import { lookup as dnsLookup } from 'dns/promises';
import { isIP } from 'net';
import { normalizeText } from '../common/categorize';
import { htmlToText, isPrivateAddress } from '../quick-check/safe-fetch';

/**
 * Lần theo một đường link để biết nó thật sự trỏ tới đâu, KHÔNG chạy JavaScript, KHÔNG tải file.
 *
 * - Đi theo chuyển hướng HTTP (3xx), `<meta http-equiv="refresh">` và lệnh `location = "..."`
 *   đơn giản trong trang, tối đa `MAX_HOPS` bước.
 * - Chống SSRF ở TỪNG bước: chỉ http/https, cổng 80/443, tên miền phải trỏ ra IP công khai.
 * - File APK nhận diện qua header / đuôi file, không đọc nội dung.
 * - Chỉ đọc tối đa `MAX_BYTES` của trang cuối để lấy tiêu đề, chữ và các ô nhập nhạy cảm.
 *
 * Lưu ý: vẫn còn khe DNS rebinding giữa lúc kiểm và lúc kết nối; chấp nhận cho phạm vi demo.
 */
export const MAX_HOPS = 5;
export const INSPECT_TIMEOUT_MS = 4000;
const MAX_BYTES = 512 * 1024;
const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 KhoanDa-LinkCheck/1.0';

export type LinkHop = {
  url: string;
  status: number;
  via: 'http' | 'meta' | 'script';
};

export type LinkInspection = {
  /** Link người dùng gửi (đã thêm https:// nếu thiếu). */
  url: string;
  /** Trang cuối cùng sau các bước chuyển hướng (bằng `url` nếu không chuyển). */
  finalUrl: string;
  /** Các bước đã đi qua, theo thứ tự; bước cuối là trang cuối. */
  hops: LinkHop[];
  /** Mọi tên miền đã đi qua, không trùng, theo thứ tự. */
  hosts: string[];
  /** IP của tên miền cuối. */
  ips: string[];
  /** Mở được trang cuối (có phản hồi HTTP). */
  reachable: boolean;
  /** Lý do dừng nếu không mở được: timeout, dns, private_address, too_many_redirects, ... */
  error?: string;
  status?: number;
  contentType?: string;
  isApk: boolean;
  title: string | null;
  /** Chữ của trang cuối (đã bỏ thẻ HTML, tối đa 4000 ký tự). */
  text: string | null;
  /** Trang có ô nhập mật khẩu. */
  asksPassword: boolean;
  /** Trang có ô nhập OTP, mã PIN, số thẻ, CVV. */
  asksOtpOrCard: boolean;
};

export type InspectDeps = {
  fetch: typeof fetch;
  lookup: (host: string) => Promise<{ address: string }[]>;
  timeoutMs?: number;
};

const defaultDeps: InspectDeps = {
  fetch: (input: string | URL | Request, init?: RequestInit) =>
    fetch(input, init),
  lookup: (host) => dnsLookup(host, { all: true }),
};

class StopError extends Error {}

/** Thêm https:// nếu người dùng dán thiếu, ném lỗi nếu không phải URL. */
export function normalizeUrl(raw: string): URL {
  const s = raw.trim();
  return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
}

async function publicAddresses(url: URL, deps: InspectDeps): Promise<string[]> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new StopError('protocol');
  if (url.username || url.password) throw new StopError('credentials_in_url');
  if (url.port && url.port !== '80' && url.port !== '443')
    throw new StopError('port');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let addrs: { address: string }[];
  try {
    addrs = isIP(host) ? [{ address: host }] : await deps.lookup(host);
  } catch {
    throw new StopError('dns');
  }
  if (!addrs.length) throw new StopError('dns');
  if (addrs.some((a) => isPrivateAddress(a.address)))
    throw new StopError('private_address');
  return addrs.map((a) => a.address);
}

export async function inspectLink(
  raw: string,
  deps: InspectDeps = defaultDeps,
): Promise<LinkInspection> {
  const start = normalizeUrl(raw);
  const result: LinkInspection = {
    url: start.toString(),
    finalUrl: start.toString(),
    hops: [],
    hosts: [start.hostname],
    ips: [],
    reachable: false,
    isApk: false,
    title: null,
    text: null,
    asksPassword: false,
    asksOtpOrCard: false,
  };
  const signal = AbortSignal.timeout(deps.timeoutMs ?? INSPECT_TIMEOUT_MS);

  let url = start;
  try {
    for (let step = 0; ; step++) {
      result.finalUrl = url.toString();
      if (!result.hosts.includes(url.hostname)) result.hosts.push(url.hostname);
      result.ips = await publicAddresses(url, deps);
      if (step > MAX_HOPS) throw new StopError('too_many_redirects');

      // Đuôi .apk thì không cần mở: chỉ hỏi header bằng HEAD
      const pathApk = /\.apk$/i.test(url.pathname);
      const res = await deps.fetch(url, {
        method: pathApk ? 'HEAD' : 'GET',
        redirect: 'manual',
        signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        },
      });
      result.reachable = true;
      result.status = res.status;
      result.contentType = res.headers.get('content-type') ?? undefined;

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        result.hops.push({
          url: url.toString(),
          status: res.status,
          via: 'http',
        });
        await res.body?.cancel().catch(() => undefined);
        if (!loc) break;
        url = new URL(loc, url);
        continue;
      }

      const disposition = res.headers.get('content-disposition') ?? '';
      if (
        pathApk ||
        /android\.package-archive/i.test(result.contentType ?? '') ||
        /\.apk\b/i.test(disposition)
      ) {
        result.isApk = true;
        result.hops.push({
          url: url.toString(),
          status: res.status,
          via: 'http',
        });
        await res.body?.cancel().catch(() => undefined);
        break;
      }

      if (
        !/text\/html|application\/xhtml|text\/plain/i.test(
          result.contentType ?? '',
        ) ||
        !res.body
      ) {
        result.hops.push({
          url: url.toString(),
          status: res.status,
          via: 'http',
        });
        await res.body?.cancel().catch(() => undefined);
        break;
      }

      const html = await readLimited(res.body, MAX_BYTES);
      const next = clientRedirect(html, url);
      if (next) {
        result.hops.push({
          url: url.toString(),
          status: res.status,
          via: next.via,
        });
        url = next.url;
        continue;
      }

      result.hops.push({
        url: url.toString(),
        status: res.status,
        via: 'http',
      });
      result.title = titleOf(html);
      result.text = htmlToText(html) || null;
      result.asksPassword = /<input\b[^>]*\btype\s*=\s*["']?password/i.test(
        html,
      );
      result.asksOtpOrCard = asksOtpOrCard(html);
      break;
    }
  } catch (err) {
    result.error =
      err instanceof StopError
        ? err.message
        : (err as Error).name === 'TimeoutError' ||
            (err as Error).name === 'AbortError'
          ? 'timeout'
          : 'fetch_failed';
  }
  return result;
}

/** `<meta http-equiv="refresh" content="0;url=...">` hoặc `location.href = "..."` đơn giản. */
function clientRedirect(
  html: string,
  base: URL,
): { url: URL; via: 'meta' | 'script' } | null {
  const head = html.slice(0, 20_000);
  const meta = head.match(
    /<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["']?\s*\d+\s*;\s*url\s*=\s*['"]?([^"'>\s]+)/i,
  );
  const script = head.match(
    /(?:window\.|document\.)?location(?:\.href)?\s*(?:=|\.replace\(|\.assign\()\s*["']([^"']+)["']/i,
  );
  const target = meta?.[1] ?? script?.[1];
  if (!target) return null;
  try {
    const url = new URL(target, base);
    if (url.toString() === base.toString()) return null;
    return { url, via: meta ? 'meta' : 'script' };
  } catch {
    return null;
  }
}

function titleOf(html: string): string | null {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const t = m ? htmlToText(m[1]).slice(0, 200) : '';
  return t || null;
}

const SECRET_FIELD =
  /otp|cvv|cvc|card.?number|cardno|so the|ma the|ma xac (thuc|nhan)|ma pin|\bpin\b|mat khau giao dich/;

function asksOtpOrCard(html: string): boolean {
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) {
    const attrs = [
      ...m[0].matchAll(
        /\b(?:name|id|placeholder|autocomplete|aria-label)\s*=\s*["']([^"']*)["']/gi,
      ),
    ]
      .map((a) => a[1])
      .join(' ');
    if (SECRET_FIELD.test(normalizeText(attrs))) return true;
    if (/cc-number|cc-csc|one-time-code/i.test(m[0])) return true;
  }
  return false;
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

/** Bọc thành provider để test e2e thay bằng bản giả (không ra internet). */
@Injectable()
export class LinkInspector {
  inspect(url: string): Promise<LinkInspection> {
    return inspectLink(url);
  }
}
