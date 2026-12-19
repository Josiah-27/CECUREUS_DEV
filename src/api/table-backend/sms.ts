/**
 * SMS URL formatter for the configured gateway. EXPO_PUBLIC gateway values are bundled in the
 * Android app; use a test account and rotate it before moving this integration to production.
 *
 * Use HTTPS. This transport protects credentials in transit but does not hide them from someone
 * who extracts or instruments the app.
 * Supported URL placeholders:
 *   {mobile}    10-digit number, e.g. 9876543210
 *   {mobile91}  with country code, e.g. 919876543210
 *   {message}   the URL-encoded SMS text
 *   {otp}       the bare code (for gateways that take the OTP as its own parameter)
 *   {date}      the current IST date and time, URL-encoded (SMS Integra's dtTimeNow)
 * The text must match the DLT-approved template exactly ({otp} placeholder).
 */

export const DEFAULT_SMS_MESSAGE =
  'Use {otp} as one time password (OTP) to login to your CecureUs EAP portal. Valid for 10 minutes.';

export type SmsConfig = {
  /** Gateway URL with placeholders; null = not configured yet. */
  urlTemplate: string | null;
  messageTemplate: string;
};

export class SmsError extends Error {
  readonly code: 'SMS_NOT_CONFIGURED' | 'SMS_FAILED';
  constructor(code: SmsError['code'], message: string) {
    super(message);
    this.name = 'SmsError';
    this.code = code;
  }
}

/** Words a gateway uses when it answers 200 but did not accept the message. */
const REJECTED = /invalid|error|fail|denied|insufficient|expired|blocked|unauthori[sz]ed|not\s+(valid|allowed|found|enough)|please provide/i;

export function gatewayRejected(reply: string): boolean {
  return REJECTED.test(reply);
}

/** IST "YYYY-MM-DD HH:mm:ss". */
function istDateTime(ms: number): string {
  return new Date(ms + 5.5 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

export function buildSmsUrl(
  template: string,
  mobileE164: string,
  otp: string,
  messageTemplate: string,
  nowMs: number = Date.now(),
): string {
  const ten = mobileE164.replace(/^\+91/, '');
  const message = messageTemplate.split('{otp}').join(otp);
  return template
    .split('{date}').join(encodeURIComponent(istDateTime(nowMs)))
    .split('{mobile91}').join(`91${ten}`)
    .split('{mobile}').join(ten)
    .split('{message}').join(encodeURIComponent(message))
    .split('{otp}').join(otp);
}

export async function sendOtpSms(
  config: SmsConfig,
  mobileE164: string,
  otp: string,
  fetchImpl: typeof fetch = (i, init) => globalThis.fetch(i, init),
): Promise<void> {
  if (!config.urlTemplate) {
    throw new SmsError('SMS_NOT_CONFIGURED', 'SMS gateway is not configured');
  }
  // A browser may send the request but not read the gateway's reply (the gateway sends no CORS
  // headers), so the web build sends without reading it. Phones read and check the reply.
  const inBrowser = typeof document !== 'undefined';
  let res: Response;
  try {
    res = await fetchImpl(
      buildSmsUrl(config.urlTemplate, mobileE164, otp, config.messageTemplate),
      inBrowser ? { method: 'GET', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer' } : { method: 'GET' },
    );
  } catch {
    throw new SmsError('SMS_FAILED', 'SMS gateway unreachable');
  }
  if (res.type === 'opaque') return;
  if (!res.ok) throw new SmsError('SMS_FAILED', `SMS gateway returned ${res.status}`);
  const reply = (await res.text().catch(() => '')).trim().slice(0, 200);
  if (gatewayRejected(reply)) {
    throw new SmsError('SMS_FAILED', 'SMS gateway refused the message');
  }
}

/**
 * Sends a plain notification SMS using the configured SMS Integra gateway.
 * Temporarily reuses the existing OTP gateway URL and template ID.
 */
export async function sendTextSms(
  config: SmsConfig,
  mobileE164: string,
  message: string,
  fetchImpl: typeof fetch = (i, init) => globalThis.fetch(i, init),
): Promise<void> {
  if (!config.urlTemplate) {
    throw new SmsError('SMS_NOT_CONFIGURED', 'SMS gateway is not configured');
  }

  const url = buildSmsUrl(
    config.urlTemplate,
    mobileE164,
    '',
    message,
  );

  const inBrowser = typeof document !== 'undefined';

  let res: Response;

  try {
    res = await fetchImpl(
      url,
      inBrowser
        ? {
            method: 'GET',
            mode: 'no-cors',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
          }
        : { method: 'GET' },
    );
  } catch {
    throw new SmsError('SMS_FAILED', 'SMS gateway unreachable');
  }

  if (res.type === 'opaque') return;

  if (!res.ok) {
    throw new SmsError('SMS_FAILED', `SMS gateway returned ${res.status}`);
  }

  const reply = (await res.text().catch(() => '')).trim().slice(0, 200);

  if (gatewayRejected(reply)) {
    throw new SmsError('SMS_FAILED', 'SMS gateway refused the message');
  }
}

