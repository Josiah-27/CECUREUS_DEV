/**
 * Environment configuration.
 *
 * Only EXPO_PUBLIC_* values are available in the client bundle, and they are
 * PUBLIC: never put secrets (SMS credentials, DB passwords, API keys) here.
 * Expo inlines these at build time only when accessed as `process.env.EXPO_PUBLIC_X`.
 */

export type AppEnv = {
  apiBaseUrl: string;
  brevoSenderEmail: string;
  mediaBaseUrl: string;
  privacyPolicyUrl: string;
  termsUrl: string;
  resendApiKey: string | null;
  brevoApiKey: string | null;
  appEnv: 'development' | 'preview' | 'production';
  /** Development only: the app talks to a built-in fake backend instead of the network. */
  demoMode: boolean;
  /**
   * 'table': the app implements its API on top of the CecureUs table API (src/api/table-backend).
   * 'api':   the app calls a server that implements docs/API_CONTRACT.md at apiBaseUrl.
   */
  backend: 'table' | 'api';
  /** Table API base, e.g. https://eap.cecureus.com/api (backend = 'table'). */
  tableApiUrl: string | null;
  /** SMS gateway URL with {mobile}/{mobile91}/{message}/{otp}/{date} placeholders (backend = 'table'). */
  smsUrlTemplate: string | null;
  /** DLT-approved SMS text with an {otp} placeholder. */
  smsMessage: string | null;
};

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnvError';
  }
}

type RawEnv = {
  EXPO_PUBLIC_BREVO_SENDER_EMAIL?: string;
  EXPO_PUBLIC_BREVO_API_KEY?: string;
  EXPO_PUBLIC_API_BASE_URL?: string;
  EXPO_PUBLIC_MEDIA_BASE_URL?: string;
  EXPO_PUBLIC_RESEND_API_KEY?: string;
  EXPO_PUBLIC_PRIVACY_POLICY_URL?: string;
  EXPO_PUBLIC_TERMS_URL?: string;
  EXPO_PUBLIC_APP_ENV?: string;
  EXPO_PUBLIC_DEMO_MODE?: string;
  EXPO_PUBLIC_BACKEND?: string;
  EXPO_PUBLIC_TABLE_API_URL?: string;
  EXPO_PUBLIC_SMS_URL_TEMPLATE?: string;
  EXPO_PUBLIC_SMS_MESSAGE?: string;
};

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '10.0.2.2'];
/** Private LAN ranges, so a phone on the same Wi-Fi can reach a dev mock server on the PC. */
const PRIVATE_LAN = /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/;

function validateUrl(name: string, value: string | undefined, appEnv: AppEnv['appEnv']): string {
  if (!value) throw new EnvError(`${name} is not set`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new EnvError(`${name} is not a valid URL — it must start with http:// or https:// (got "${value}")`);
  }
  const isLocal = LOCAL_HOSTS.includes(url.hostname) || PRIVATE_LAN.test(url.hostname);
  if (url.protocol !== 'https:' && !(appEnv === 'development' && isLocal)) {
    throw new EnvError(`${name} must use https`);
  }
  return value.replace(/\/+$/, '');
}

export function parseEnv(raw: RawEnv): AppEnv {
  const appEnvRaw = raw.EXPO_PUBLIC_APP_ENV ?? 'development';
  if (appEnvRaw !== 'development' && appEnvRaw !== 'preview' && appEnvRaw !== 'production') {
    throw new EnvError('EXPO_PUBLIC_APP_ENV must be development, preview or production');
  }
  const appEnv = appEnvRaw;
  const demoMode = raw.EXPO_PUBLIC_DEMO_MODE === 'true';
  if (demoMode && appEnv !== 'development') {
    throw new EnvError('EXPO_PUBLIC_DEMO_MODE is only allowed when EXPO_PUBLIC_APP_ENV=development');
  }
  const backendRaw = raw.EXPO_PUBLIC_BACKEND?.trim() || 'api';
  if (backendRaw !== 'table' && backendRaw !== 'api') {
    throw new EnvError('EXPO_PUBLIC_BACKEND must be table or api');
  }
  const backend = backendRaw;
  const tableApiUrl =
    backend === 'table' && !demoMode ? validateUrl('EXPO_PUBLIC_TABLE_API_URL', raw.EXPO_PUBLIC_TABLE_API_URL, appEnv) : null;
  const smsTemplate = raw.EXPO_PUBLIC_SMS_URL_TEMPLATE?.trim() || null;
  if (smsTemplate) {
    // Placeholders are not valid URL characters everywhere; check the URL with them filled in.
    validateUrl('EXPO_PUBLIC_SMS_URL_TEMPLATE', smsTemplate.replace(/\{(mobile91|mobile|message|otp|date)\}/g, '0'), appEnv);
  }
  const smsMessage = raw.EXPO_PUBLIC_SMS_MESSAGE?.trim() || null;
  if (smsMessage && !smsMessage.includes('{otp}')) {
    throw new EnvError('EXPO_PUBLIC_SMS_MESSAGE must contain {otp}');
  }
  return {
    appEnv,
    demoMode,
    backend,
    brevoSenderEmail:
    raw.EXPO_PUBLIC_BREVO_SENDER_EMAIL?.trim() || '',
    brevoApiKey: raw.EXPO_PUBLIC_BREVO_API_KEY?.trim() || null,
    resendApiKey: raw.EXPO_PUBLIC_RESEND_API_KEY?.trim() || null,
    tableApiUrl,
    smsUrlTemplate: smsTemplate,
    smsMessage,
    // Demo mode and the table backend answer requests inside the app, so the API URL is optional.
    apiBaseUrl: validateUrl(
      'EXPO_PUBLIC_API_BASE_URL',
      demoMode ? (raw.EXPO_PUBLIC_API_BASE_URL ?? DEMO_API_BASE_URL) : backend === 'table' ? TABLE_BACKEND_BASE_URL : raw.EXPO_PUBLIC_API_BASE_URL,
      appEnv,
    ),
    mediaBaseUrl: validateUrl('EXPO_PUBLIC_MEDIA_BASE_URL', raw.EXPO_PUBLIC_MEDIA_BASE_URL, appEnv),
    privacyPolicyUrl: validateUrl(
      'EXPO_PUBLIC_PRIVACY_POLICY_URL',
      raw.EXPO_PUBLIC_PRIVACY_POLICY_URL,
      appEnv,
    ),
    termsUrl: validateUrl('EXPO_PUBLIC_TERMS_URL', raw.EXPO_PUBLIC_TERMS_URL, appEnv),
  };
}

/** Placeholder base URL used by the in-app fake backend in demo mode. */
export const DEMO_API_BASE_URL = 'http://localhost:4000/v1';

/** Internal base URL for the table backend; requests to it are answered in-app, never sent. */
export const TABLE_BACKEND_BASE_URL = 'https://table-backend.local/v1';

let cached: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cached) {
    cached = parseEnv({
      EXPO_PUBLIC_BREVO_SENDER_EMAIL:process.env.EXPO_PUBLIC_BREVO_SENDER_EMAIL,
      EXPO_PUBLIC_BREVO_API_KEY: process.env.EXPO_PUBLIC_BREVO_API_KEY,
      EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL,
      EXPO_PUBLIC_RESEND_API_KEY: process.env.EXPO_PUBLIC_RESEND_API_KEY,
      EXPO_PUBLIC_MEDIA_BASE_URL: process.env.EXPO_PUBLIC_MEDIA_BASE_URL,
      EXPO_PUBLIC_PRIVACY_POLICY_URL: process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL,
      EXPO_PUBLIC_TERMS_URL: process.env.EXPO_PUBLIC_TERMS_URL,
      EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
      EXPO_PUBLIC_DEMO_MODE: process.env.EXPO_PUBLIC_DEMO_MODE,
      EXPO_PUBLIC_BACKEND: process.env.EXPO_PUBLIC_BACKEND,
      EXPO_PUBLIC_TABLE_API_URL: process.env.EXPO_PUBLIC_TABLE_API_URL,
      EXPO_PUBLIC_SMS_URL_TEMPLATE: process.env.EXPO_PUBLIC_SMS_URL_TEMPLATE,
      EXPO_PUBLIC_SMS_MESSAGE: process.env.EXPO_PUBLIC_SMS_MESSAGE,
    });
  }
  return cached;
}
