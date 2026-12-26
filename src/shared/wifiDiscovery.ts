import crypto from 'crypto';

/**
 * Normalizes a client IP address extracted from HTTP/WebSocket upgrade headers
 * so IPv4, IPv4-mapped IPv6 (::ffff:1.2.3.4), and localhost variants match consistently.
 */
export function normalizeClientIp(rawIp: string | string[] | undefined, fallbackRemote?: string): string {
  let candidate = '';
  if (Array.isArray(rawIp) && rawIp.length > 0) {
    candidate = rawIp[0] ?? '';
  } else if (typeof rawIp === 'string' && rawIp.trim()) {
    candidate = rawIp.split(',')[0]?.trim() ?? '';
  } else if (typeof fallbackRemote === 'string') {
    candidate = fallbackRemote.trim();
  }

  if (!candidate) return '';

  // Strip bracketed IPv6 ports like [::1]:12345 or IPv4:port like 1.2.3.4:54321
  if (candidate.startsWith('[')) {
    const closeIdx = candidate.indexOf(']');
    if (closeIdx > 1) candidate = candidate.slice(1, closeIdx);
  } else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(candidate)) {
    candidate = candidate.slice(0, candidate.lastIndexOf(':'));
  }

  if (candidate.startsWith('::ffff:')) {
    candidate = candidate.slice('::ffff:'.length);
  }
  if (candidate === '::1' || candidate === '0:0:0:0:0:0:0:1') {
    return '127.0.0.1';
  }
  return candidate.toLowerCase();
}

export function getUtcDayKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Privacy-preserving Same Wi-Fi IP hasher.
 * Rotates salt every UTC day and mixes with an in-memory random server secret
 * so client IPs are never stored, logged, or correlated across days.
 */
export class DailyIpHasher {
  private serverSecret: string;
  private currentDay: string;
  private dailySalt: string;

  constructor(serverSecret = crypto.randomBytes(32).toString('hex'), nowMs = Date.now()) {
    this.serverSecret = serverSecret;
    this.currentDay = getUtcDayKey(nowMs);
    this.dailySalt = crypto.randomBytes(16).toString('hex');
  }

  public rotateIfNeeded(nowMs = Date.now()): void {
    const dayKey = getUtcDayKey(nowMs);
    if (dayKey !== this.currentDay) {
      this.currentDay = dayKey;
      this.dailySalt = crypto.randomBytes(16).toString('hex');
    }
  }

  public getCurrentDay(): string {
    return this.currentDay;
  }

  public hashIp(normalizedIp: string, nowMs = Date.now()): string {
    if (!normalizedIp) return '';
    this.rotateIfNeeded(nowMs);
    return crypto
      .createHmac('sha256', `${this.serverSecret}:${this.currentDay}:${this.dailySalt}`)
      .update(normalizedIp)
      .digest('hex')
      .slice(0, 24);
  }
}
