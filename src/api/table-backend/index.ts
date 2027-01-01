/**
 * "Table backend": implements the app's API (docs/API_CONTRACT.md paths) on the device, on top of
 * the CecureUs table API (/api/{table}[/{id}], GET/POST/PUT/DELETE only).
 *
 * It plugs in as the API client's `fetch`, so screens, schemas and tests are unchanged. When the
 * CecureUs server implements these endpoints itself, set EXPO_PUBLIC_BACKEND=api and this module
 * is no longer used. See docs/TABLE_BACKEND.md for the rules it enforces and its limits.
 *
 * Tables used:
 *   employee_list        read (sign-in lookup, profile) · POST (new sign-up, after the number is
 *                        verified by SMS code) · PUT (profile edit, deletion request)
 *   doctor_list          read only (sanitised counsellor directory)
 *   booking_appointment  read · POST (book) · PUT (cancel)
 */
import { getRandomValues, randomUUID } from 'expo-crypto';

import { readJson, writeJson } from '@/local/secure-json-store';



import {
  sendBookingEmail,
  type BrevoConfig
} from './brevo';
import {
  bookingMinutes,
  cleanText,
  expertiseOf,
  isActiveDoctor,
  isActiveEmployee,
  isCancelledBooking,
  newBookingRow,
  newEmployeeRow,
  normalizeDbMobile,
  overlaps,
  str,
  toBooking,
  toCounsellor,
  toUser,
  type Row,
} from './mapping';
import {
  sendOtpSms,
  sendTextSms,
  SmsError,
  type SmsConfig,
} from './sms';
import { createTableApi, insertedId, TableApiError } from './table-api';
import {
  addDaysYmd,
  isoToIst,
  IST_TIMEZONE,
  istToIso,
  isYmd,
  legacyTimestamp,
  parseClock,
} from './time';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_RESEND_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
/** SMS cost protection: at most this many codes per number per hour. */
export const OTP_MAX_PER_HOUR = 5;
/** Across every number tried from this device (protects SMS credits from one phone cycling numbers). */
export const OTP_DEVICE_MAX_PER_HOUR = 8;
export const OTP_DEVICE_MAX_PER_DAY = 20;
/** Wrong codes from this device, across all requests, before code entry is paused. */
export const OTP_WRONG_MAX = 10;
export const OTP_WRONG_WINDOW_MS = 15 * 60 * 1000;
/** How many times this device may do each kind of write within the window. */
export const WRITE_LIMITS = {
  booking: { max: 5, windowMs: 3600 * 1000, message: 'You have made several bookings in a short time. Please try again later.' },
  cancel: { max: 10, windowMs: 3600 * 1000, message: 'You have cancelled several sessions in a short time. Please try again later.' },
  profile: { max: 10, windowMs: 3600 * 1000, message: 'You have changed your profile several times. Please try again later.' },
  signup: { max: 3, windowMs: 24 * 3600 * 1000, message: 'Too many accounts have been created from this device. Please try again tomorrow.' },
  deactivation: { max: 3, windowMs: 24 * 3600 * 1000, message: 'Please try again tomorrow, or contact CecureUs for help.' },
  deletion: { max: 3, windowMs: 24 * 3600 * 1000, message: 'Please try again tomorrow, or contact CecureUs at connect@cecureus.com.' },
} as const;
type WriteKind = keyof typeof WRITE_LIMITS;
const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
export const PAGE_SIZE = 10;
/** Bookable hours in IST: first slot 10:00 AM, last slot 8:00–9:00 PM (matches existing bookings). */
export const DEFAULT_SLOT_HOURS = { start: 10, end: 21 };
export const SLOT_MINUTES = 60;
/** Slots starting sooner than this are not offered. */
export const BOOKING_LEAD_MS = 60 * 60 * 1000;
const MAX_AVAILABILITY_DAYS = 31;

const LANGUAGES = ['English', 'Hindi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Bengali', 'Marathi', 'Gujarati'];

type Session = { empId: string; expiresAt: number };
/** Details of a sign-up that is waiting for its SMS code to be verified. */
/** Details of a registration waiting for both phone and email verification. */
type Signup = {
  firstName: string;
  lastName: string;
  email: string;
  userType: 'corporate' | 'individual';
  companyName: string;
};

type PendingOtp = {
  empId: string | null;
  signup: Signup | null;
  mobile: string;
  code: string;
  issuedAt: number;
  attempts: number;
  stage: 'phone' | 'email' | 'login';
};
const INACTIVE_MESSAGE = 'Your account is not active. Please contact CecureUs at connect@cecureus.com.';
type Sessions = Record<string, Session>;

export type SessionStorage = { read(): Promise<Sessions>; write(sessions: Sessions): Promise<void> };

/**
 * Rate-limit history (times only, never codes). It is kept in the device keystore so that closing
 * and reopening the app does not reset the limits.
 */
export type Limits = {
  /** SMS send times per number, last hour. */
  sms: Record<string, number[]>;
  /** Every SMS send time from this device, last 24 hours. */
  device: number[];
  /** Wrong-code times from this device. */
  wrong: number[];
  /** Write times per kind. */
  writes: Record<string, number[]>;
};
export type LimitStorage = { read(): Promise<unknown>; write(limits: Limits): Promise<void> };

const times = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)).slice(-200) : [];
const timesByKey = (v: unknown): Record<string, number[]> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v as Record<string, unknown>).slice(0, 200).map(([k, t]) => [k, times(t)]))
    : {};
/** Stored data is never trusted to have the right shape. */
function toLimits(raw: unknown): Limits {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { sms: timesByKey(r.sms), device: times(r.device), wrong: times(r.wrong), writes: timesByKey(r.writes) };
}

export type TableBackendOptions = {
  /** Base URL the API client is configured with (requests are matched relative to it). */
  baseUrl: string;
  /** e.g. https://eap.cecureus.com/api */
  tableApiUrl: string;
  sms: SmsConfig;
  brevo: BrevoConfig;
  /** Network for the table API and SMS gateway (defaults to global fetch). */
  fetchImpl?: typeof fetch;
  sessionStorage?: SessionStorage;
  limitStorage?: LimitStorage;
  now?: () => number;
  generateOtp?: () => string;
  generateToken?: () => string;
  slotHours?: { start: number; end: number };
};

type Result = { status: number; body: unknown; retryAfter?: number };
const ok = (data: unknown, status = 200): Result => ({ status, body: { status: true, data } });
const fail = (status: number, message: string, code: string, retryAfter?: number): Result => ({
  status,
  body: { status: false, message, code },
  retryAfter,
});

function secureOtp(): string {
  const [n] = getRandomValues(new Uint32Array(1));
  return String(n % 1_000_000).padStart(6, '0');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function defaultSessionStorage(): SessionStorage {
  const KEY = 'cecureus.table.sessions.v1';
  return {
    read: () => readJson<Sessions>(KEY, {}),
    write: (sessions) => writeJson(KEY, sessions),
  };
}

function defaultLimitStorage(): LimitStorage {
  const KEY = 'cecureus.table.limits.v1';
  return {
    read: () => readJson<unknown>(KEY, null),
    write: (limits) => writeJson(KEY, limits),
  };
}

export function createTableBackend(opts: TableBackendOptions) {
  const now = opts.now ?? (() => Date.now());
  const generateOtp = opts.generateOtp ?? secureOtp;
  const nextOtp = (previous?: string): string | null => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateOtp();
      if (/^\d{6}$/.test(code) && code !== previous) return code;
    }
    return null;
  };
  const generateToken = opts.generateToken ?? (() => `${randomUUID()}${randomUUID()}`.replace(/-/g, ''));
  const storage = opts.sessionStorage ?? defaultSessionStorage();
  const limitStorage = opts.limitStorage ?? defaultLimitStorage();
  const net: typeof fetch = (i, init) => (opts.fetchImpl ?? globalThis.fetch)(i, init);
  const tables = createTableApi({ baseUrl: opts.tableApiUrl, fetchImpl: net });

  // ---- in-memory state (OTP codes never leave memory and are never written to the tables) ----
  const otps = new Map<string, PendingOtp>();

  // ---- rate limits (persisted; a time set in the future still counts, so winding the clock back does not help) ----
  let limits: Limits | null = null;
  const within = (list: number[], windowMs: number) => list.filter((at) => now() - at < windowMs);
  async function loadLimits(): Promise<Limits> {
    if (!limits) limits = toLimits(await limitStorage.read().catch(() => null));
    const l = limits;
    l.device = within(l.device, DAY_MS);
    l.wrong = within(l.wrong, OTP_WRONG_WINDOW_MS);
    for (const [k, v] of Object.entries(l.sms)) {
      const kept = within(v, HOUR_MS);
      if (kept.length) l.sms[k] = kept;
      else delete l.sms[k];
    }
    for (const k of Object.keys(l.writes)) l.writes[k] = within(l.writes[k], DAY_MS);
    return l;
  }
  async function saveLimits() {
    if (limits) await limitStorage.write(limits).catch(() => undefined);
  }
  /** Seconds until the oldest of `list` leaves the window (at least 1). */
  const waitFor = (list: number[], windowMs: number) => Math.max(1, Math.ceil((windowMs - (now() - Math.min(...list))) / 1000));

  /** Returns the 429 to send when this device has done `kind` too often; otherwise null. */
  async function writeBlocked(kind: WriteKind): Promise<Result | null> {
    const rule = WRITE_LIMITS[kind];
    const recent = within((await loadLimits()).writes[kind] ?? [], rule.windowMs);
    return recent.length >= rule.max ? fail(429, rule.message, 'RATE_LIMITED', waitFor(recent, rule.windowMs)) : null;
  }
  async function recordWrite(kind: WriteKind) {
    const l = await loadLimits();
    l.writes[kind] = [...(l.writes[kind] ?? []), now()];
    await saveLimits();
  }
  let sessions: Sessions | null = null;

  async function loadSessions(): Promise<Sessions> {
    if (!sessions) sessions = await storage.read().catch(() => ({}));
    return sessions;
  }
  async function saveSessions() {
    if (sessions) await storage.write(sessions).catch(() => undefined);
  }

  // ---- short read cache so screens don't re-download whole tables on every render ----
  const cache = new Map<string, { at: number; rows: Row[] }>();
  async function cachedList(
  table: 'doctor_list' | 'booking_appointment' | 'doctor_timelist',
  ttlMs: number,
  signal?: AbortSignal,
) {
  const hit = cache.get(table);

  if (hit && now() - hit.at < ttlMs) {
    return hit.rows;
  }

  const rows = await tables.list(table, signal);

  cache.set(table, { at: now(), rows });

  return rows;
}

const doctors = (signal?: AbortSignal) =>
  cachedList('doctor_list', 5 * 60 * 1000, signal);

const bookingsCached = (signal?: AbortSignal) =>
  cachedList('booking_appointment', 30 * 1000, signal);

const doctorTimetables = (signal?: AbortSignal) =>
  cachedList('doctor_timelist', 30 * 1000, signal);

async function bookingsFresh(signal?: AbortSignal) {
  cache.delete('booking_appointment');
  return bookingsCached(signal);
}

async function doctorTimetablesFresh(signal?: AbortSignal) {
  cache.delete('doctor_timelist');
  return doctorTimetables(signal);
}
  const employeeCache = new Map<string, { at: number; row: Row | null }>();
  async function employee(id: string, signal?: AbortSignal, fresh = false) {
    const hit = employeeCache.get(id);
    if (!fresh && hit && now() - hit.at < 60 * 1000) return hit.row;
    const row = await tables.get('employee_list', id, signal);
    employeeCache.set(id, { at: now(), row });
    return row;
  }

  async function openSession(row: Row) {
    const all = await loadSessions();
    for (const [t, s] of Object.entries(all)) if (s.expiresAt <= now()) delete all[t];
    const token = generateToken();
    const expiresAt = now() + SESSION_TTL_MS;
    all[token] = { empId: str(row.emp_id), expiresAt };
    await saveSessions();
    return { accessToken: token, expiresAt: new Date(expiresAt).toISOString(), user: toUser(row) };
  }

  async function dropSessionsFor(empId: string) {
    const all = await loadSessions();
    for (const [t, s] of Object.entries(all)) if (s.empId === empId) delete all[t];
    await saveSessions();
  }

  // ---------------- routes ----------------

  /** Cooldown and hourly cap for one number; returns the 429 to send, or the recent send times. */
  async function smsAllowance(mobile: string): Promise<{ blocked: Result } | { sent: number[] }> {
    const t = now();
    const l = await loadLimits();
    const sent = l.sms[mobile] ?? [];
    const last = sent[sent.length - 1];
    if (last !== undefined && t - last < OTP_RESEND_MS) {
      const wait = Math.ceil((OTP_RESEND_MS - (t - last)) / 1000);
      return { blocked: fail(429, 'Please wait before requesting another code.', 'OTP_COOLDOWN', wait) };
    }
    if (sent.length >= OTP_MAX_PER_HOUR) {
      const wait = Math.ceil((3600 * 1000 - (t - sent[0])) / 1000);
      return { blocked: fail(429, 'Too many codes requested. Please try again later.', 'OTP_LIMIT', wait) };
    }
    const deviceHour = within(l.device, HOUR_MS);
    if (deviceHour.length >= OTP_DEVICE_MAX_PER_HOUR) {
      return { blocked: fail(429, 'Too many codes requested from this device. Please try again later.', 'OTP_LIMIT', waitFor(deviceHour, HOUR_MS)) };
    }
    if (l.device.length >= OTP_DEVICE_MAX_PER_DAY) {
      return { blocked: fail(429, 'Too many codes requested from this device today. Please try again tomorrow.', 'OTP_LIMIT', waitFor(l.device, DAY_MS)) };
    }
    return { sent };
  }

  /** Sends a fresh code to the number and remembers what it is for (sign-in or a new sign-up). */
  async function issueOtp(
    mobile: string,
    sent: number[],
    target: Pick<PendingOtp, 'empId' | 'signup'>,
    code = generateOtp(),
  ): Promise<Result> {
    if (!/^\d{6}$/.test(code)) {
      const codeType = target.signup ? 'OTP_GENERATION_FAILED' : 'OTP_NOT_AVAILABLE';
      const message = target.signup
        ? 'Could not prepare a verification code. Please try again.'
        : 'A sign-in code is not available for this account. Please contact CecureUs.';
      return fail(target.signup ? 500 : 503, message, codeType);
    }
    try {
      await sendOtpSms(opts.sms, mobile, code, net);
    } catch (e) {
      if (e instanceof SmsError) {
        return fail(503, 'We could not send the code right now. Please try again shortly.', e.code);
      }
      throw e;
    }
    for (const [id, o] of otps) if (o.mobile === mobile) otps.delete(id);
    const requestId = generateToken();
    otps.set(requestId, {
  ...target,
  mobile,
  code,
  issuedAt: now(),
  attempts: 0,
  stage: target.signup ? 'phone' : 'login',
});
    const l = await loadLimits();
    l.sms[mobile] = [...sent, now()];
    l.device = [...l.device, now()];
    await saveLimits();
    return ok({ requestId, expiresInSeconds: OTP_TTL_MS / 1000, resendAfterSeconds: OTP_RESEND_MS / 1000 });
  }

  /** employee_list rows for a number, read fresh: the team may have just added or changed this person. */
  async function employeesWithMobile(mobile: string, signal?: AbortSignal) {
    const matches = (await tables.list('employee_list', signal)).filter((r) => normalizeDbMobile(r.emp_mobile) === mobile);
    const active = matches.filter(isActiveEmployee).sort((a, b) => Number(b.emp_id) - Number(a.emp_id));
    return { matches, active };
  }

  async function requestOtp(body: Row, signal?: AbortSignal): Promise<Result> {
    const mobile = normalizeDbMobile(body.mobile);
    if (!mobile) return fail(422, 'Enter a valid 10-digit Indian mobile number.', 'INVALID_MOBILE');
    const allowance = await smsAllowance(mobile);
    if ('blocked' in allowance) return allowance.blocked;

    const { matches, active } = await employeesWithMobile(mobile, signal);
    if (!matches.length) {
      return fail(422, 'This number is not registered with CecureUs yet.', 'NOT_REGISTERED');
    }
    if (!active.length) return fail(422, INACTIVE_MESSAGE, 'ACCOUNT_INACTIVE');
    const empId = str(active[0].emp_id);
    const code = await tables.readEmployeeOtp(empId, signal);
    if (!code) {
      return fail(503, 'A sign-in code is not available for this account. Please contact CecureUs.', 'OTP_NOT_AVAILABLE');
    }
    return issueOtp(mobile, allowance.sent, { empId, signup: null }, code);
  }

  /**
   * New sign-up, step 1: check the details and send a code to the number. Nothing is written yet —
   * the employee_list row is created only after the person proves they hold the number.
   */
  async function register(body: Row, signal?: AbortSignal): Promise<Result> {
    const mobile = normalizeDbMobile(body.mobile);
    if (!mobile) return fail(422, 'Enter a valid 10-digit Indian mobile number.', 'INVALID_MOBILE');
    const userType = body.userType === 'corporate' ? 'corporate' : 'individual';
    const signup: Signup = {
      userType,
      firstName: cleanText(body.firstName, 50),
      lastName: cleanText(body.lastName, 50),
      email: cleanText(body.email, 120).toLowerCase(),
      companyName: userType === 'corporate' ? cleanText(body.companyName, 100) : '',
    };
    if (!signup.firstName) return fail(422, 'First name is required.', 'VALIDATION');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signup.email)) return fail(422, 'Enter a valid email address.', 'VALIDATION');
    if (userType === 'corporate' && !signup.companyName) return fail(422, 'Company name is required.', 'VALIDATION');

    const tooManySignups = await writeBlocked('signup');
    if (tooManySignups) return tooManySignups;
    const allowance = await smsAllowance(mobile);
    if ('blocked' in allowance) return allowance.blocked;

    const { matches, active } = await employeesWithMobile(mobile, signal);
    if (active.length) {
      return fail(409, 'This number already has a CecureUs account. Please sign in instead.', 'ALREADY_REGISTERED');
    }
    const pending = matches
      .filter((row) => str(row.status).toLowerCase() === 'pending')
      .sort((a, b) => Number(b.emp_id) - Number(a.emp_id))[0];
    // A number the team switched off cannot be re-activated by signing up again.
    if (matches.some((row) => str(row.status).toLowerCase() !== 'pending')) return fail(422, INACTIVE_MESSAGE, 'ACCOUNT_INACTIVE');

    const code = generateOtp();
    if (!/^\d{6}$/.test(code)) return fail(500, 'Could not prepare a verification code. Please try again.', 'OTP_GENERATION_FAILED');
    const timestamp = legacyTimestamp(now());
    let empId: string;
    if (pending) {
      empId = str(pending.emp_id);
      await tables.update('employee_list', empId, {
        emp_otp: code,
        emp_name: signup.firstName,
        emp_lname: signup.lastName,
        emp_email: signup.email,
        emp_mobile: mobile.replace(/^\+91/, ''),
        emp_option: signup.userType === 'corporate' ? 'Corporate' : 'Individual',
        emp_companyname: signup.userType === 'corporate' ? signup.companyName : '',
        emp_organisationname: signup.userType === 'corporate' ? signup.companyName : '',
        status: 'Pending',
        updated_at: timestamp,
      }, signal);
    } else {
      const response = await tables.create(
        'employee_list',
        newEmployeeRow({ ...signup, mobileE164: mobile, timestamp, otp: code, status: 'Pending' }),
        signal,
      );
      const inserted = insertedId(response, 'emp_id');
      const byId = inserted ? await tables.get('employee_list', inserted, signal) : null;
      const found = byId && normalizeDbMobile(byId.emp_mobile) === mobile && str(byId.status).toLowerCase() === 'pending'
        ? byId
      : (await employeesWithMobile(mobile, signal)).matches.find((row) => str(row.status).toLowerCase() === 'pending');
      if (!found) throw new TableApiError('Pending employee was not found after insert');
      empId = str(found.emp_id);
    }
    await recordWrite('signup');

    const savedCode = await tables.readEmployeeOtp(empId, signal);
    if (!savedCode || !constantTimeEqual(savedCode, code)) {
      return fail(503, 'We could not save your verification code. Please try again.', 'OTP_STORAGE_FAILED');
    }
    const result = await issueOtp(mobile, allowance.sent, { empId, signup }, savedCode);
    if (result.status >= 500 && result.body && typeof result.body === 'object' && (result.body as Row).code !== 'OTP_STORAGE_FAILED') {
      // Do not leave a code in a pending row when SMS delivery fails.
      await tables.update('employee_list', empId, { emp_otp: '' }, signal).catch(() => undefined);
    }
    return result;
  }

  /** Activates a pending sign-up only after the same OTP is confirmed by a fresh database read. */
  async function activateSignup(empId: string, verifiedCode: string, signal?: AbortSignal): Promise<Row | null> {
    const row = await tables.get('employee_list', empId, signal);
    if (!row || str(row.status).toLowerCase() !== 'pending') return row && isActiveEmployee(row) ? row : null;
    const code = nextOtp(verifiedCode);
    if (!code) throw new TableApiError('Could not prepare the next sign-in code');
    await tables.update('employee_list', empId, {
      emp_otp: code,
      status: 'Active',
      updated_at: legacyTimestamp(now()),
    }, signal);
    return tables.get('employee_list', empId, signal);
  }

  async function verifyOtp(body: Row, signal?: AbortSignal): Promise<Result> {
    const requestId = str(body.requestId);
    const l = await loadLimits();
    if (l.wrong.length >= OTP_WRONG_MAX) {
      return fail(429, 'Too many incorrect codes. Please try again later.', 'OTP_LOCKED', waitFor(l.wrong, OTP_WRONG_WINDOW_MS));
    }
    const entry = otps.get(requestId);
    if (!entry) return fail(422, 'This code is not valid. Please request a new one.', 'OTP_INVALID');
    if (now() - entry.issuedAt > OTP_TTL_MS) {
      otps.delete(requestId);
      return fail(422, 'This code has expired. Request a new one.', 'OTP_EXPIRED');
    }
    if (entry.attempts >= OTP_MAX_ATTEMPTS) {
      return fail(429, 'Too many incorrect attempts. Request a new code.', 'OTP_LOCKED');
    }
    if (entry.empId) {
      const currentCode = await tables.readEmployeeOtp(entry.empId, signal);
      if (!currentCode || !constantTimeEqual(currentCode, entry.code)) {
        otps.delete(requestId);
        return fail(422, 'This code is no longer valid. Please request a new one.', 'OTP_INVALID');
      }
    }
    if (!constantTimeEqual(entry.code, str(body.otp))) {
      entry.attempts += 1;
      l.wrong = [...l.wrong, now()];
      await saveLimits();
      return fail(422, 'Incorrect code. Please try again.', 'OTP_INVALID');
    }
    let row: Row | null;
    if (entry.signup) {
      if (!entry.empId) return fail(422, 'This sign-up session is no longer valid.', 'REGISTRATION_EXPIRED');
      row = await activateSignup(entry.empId, entry.code, signal);
      if (!row) return fail(422, INACTIVE_MESSAGE, 'ACCOUNT_INACTIVE');
      otps.delete(requestId);
      employeeCache.set(str(row.emp_id), { at: now(), row });
    } else {
      row = entry.empId ? await employee(entry.empId, signal, true) : null;
      if (!row || !isActiveEmployee(row)) {
        otps.delete(requestId);
        return fail(422, INACTIVE_MESSAGE, 'ACCOUNT_INACTIVE');
      }
      // Consume the stored code after a successful check so it cannot be reused.
      const nextCode = nextOtp(entry.code);
      if (!nextCode) throw new TableApiError('Could not prepare the next sign-in code');
      await tables.update('employee_list', str(row.emp_id), {
        emp_otp: nextCode,
        updated_at: legacyTimestamp(now()),
      }, signal);
      otps.delete(requestId);
    }
    if (!row || !isActiveEmployee(row)) return fail(422, INACTIVE_MESSAGE, 'ACCOUNT_INACTIVE');
    return ok(await openSession(row));
  }

  async function authUser(headers: Record<string, string>, signal?: AbortSignal) {
    const token = (headers.Authorization ?? headers.authorization ?? '').replace(/^Bearer /, '');
    const all = await loadSessions();
    const session = token ? all[token] : undefined;
    if (!session || session.expiresAt <= now()) return null;
    const row = await employee(session.empId, signal);
    if (!row || !isActiveEmployee(row)) {
      // Deactivated by the CecureUs team → sign out everywhere.
      await dropSessionsFor(session.empId);
      return null;
    }
    return { row, token };
  }
  
  type SlotWindow = {
  start: number;
  end: number;
};

/**
 * Reads the doctor's two configured time windows for a particular weekday.
 * Times are stored in 12-hour format, e.g. "09:00 AM".
 */
function getDoctorWindows(
  schedule: Row,
  date: string,
): { first: SlotWindow | null; second: SlotWindow | null } {
  const days = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];

  const day = days[new Date(`${date}T00:00:00Z`).getUTCDay()];

  const readWindow = (period: 'first' | 'second'): SlotWindow | null => {
    const start = parseClock(str(schedule[`doc_${day}${period}_from`]));
    const end = parseClock(str(schedule[`doc_${day}${period}_to`]));

    // Ignore missing or invalid time ranges.
    if (start === null || end === null || end <= start) {
      return null;
    }

    return { start, end };
  };

  return {
    first: readWindow('first'),
    second: readWindow('second'),
  };
}

/**
 * Generates consecutive 60-minute appointments inside a configured window.
 * The appointment must finish before the window ends.
 */
function generateWindowSlots(window: SlotWindow | null): SlotWindow[] {
  if (!window) return [];

  const slots: SlotWindow[] = [];

  for (
    let start = window.start;
    start + SLOT_MINUTES <= window.end;
    start += SLOT_MINUTES
  ) {
    slots.push({
      start,
      end: start + SLOT_MINUTES,
    });
  }

  return slots;
}
  async function availableSlots(
  doctorId: string,
  from: string,
  to: string,
  signal?: AbortSignal,
) {
  const [allBookings, allSchedules] = await Promise.all([
    bookingsFresh(signal),
    doctorTimetables(signal),
  ]);

  const schedule = allSchedules.find(
    (row) =>
      str(row.doc_id) === doctorId &&
      str(row.status).toLowerCase() === 'active',
  );

  const earliest = now() + BOOKING_LEAD_MS;

  const days: {
    date: string;
    slots: { start: string; end: string }[];
  }[] = [];

  for (
    let i = 0, date = from;
    date <= to && i < MAX_AVAILABILITY_DAYS;
    i++, date = addDaysYmd(from, i)
  ) {
    const available: { start: string; end: string }[] = [];

    if (!schedule) {
      days.push({ date, slots: available });
      continue;
    }

    const windows = getDoctorWindows(schedule, date);

    const firstSlots = generateWindowSlots(windows.first);
    const secondSlots = generateWindowSlots(windows.second);

    const bookedIntervals = allBookings
      .filter(
        (booking) =>
          str(booking.doc_id) === doctorId &&
          str(booking.booknewdate) === date &&
          !isCancelledBooking(booking),
      )
      .map(bookingMinutes)
      .filter(
        (minutes): minutes is { start: number; end: number } =>
          !!minutes,
      );

    const isBooked = (slot: SlotWindow) =>
      bookedIntervals.some((booking) => overlaps(booking, slot));

    // The first window is fully booked only when every appointment
    // generated inside it already has an active booking.
    const firstWindowFull =
      firstSlots.length === 0 || firstSlots.every(isBooked);

    // Always offer unbooked first-window appointments.
    const slotsToOffer = [
      ...firstSlots,

      // Only unlock the second window after the first is full.
      ...(firstWindowFull ? secondSlots : []),
    ];

    for (const slot of slotsToOffer) {
      if (isBooked(slot)) continue;

      const startIso = istToIso(date, slot.start);
      const endIso = istToIso(date, slot.end);

      if (Date.parse(startIso) <= earliest) continue;

      available.push({
        start: startIso,
        end: endIso,
      });
    }

    days.push({
      date,
      slots: available,
    });
  }

  return days;
}
  async function createBooking(user: Row, body: Row, signal?: AbortSignal): Promise<Result> {
    const doctor = (await doctors(signal)).find((d) => str(d.doc_id) === str(body.counsellorId) && isActiveDoctor(d));
    if (!doctor) return fail(404, 'This counsellor is no longer available.', 'NOT_FOUND');
    const mode = str(body.mode);
    if (!['audio', 'video'].includes(mode)) return fail(422, 'Choose an audio or video session.', 'INVALID_MODE');
    const slot = isoToIst(str(body.slotStart));

if (
  !slot ||
  Date.parse(str(body.slotStart)) <= now() + BOOKING_LEAD_MS
) {
  return fail(
    409,
    'This time slot is no longer available. Please choose another.',
    'SLOT_UNAVAILABLE',
  );
}

const minutes = {
  start: slot.minutes,
  end: slot.minutes + SLOT_MINUTES,
};

const customerId = str(user.emp_id);
const docId = str(doctor.doc_id);

const sameSlot = (b: Row) => {
  const m = bookingMinutes(b);

  return (
    str(b.doc_id) === docId &&
    str(b.booknewdate) === slot.ymd &&
    !isCancelledBooking(b) &&
    !!m &&
    overlaps(m, minutes)
  );
};

const mine = (b: Row) =>
  sameSlot(b) && str(b.customer_id) === customerId;

// Always get fresh booking information before accepting a booking.
const existing = await bookingsFresh(signal);

// A retry after a lost response should not create a duplicate.
const replay = existing.find(mine);

if (replay) {
  return ok(toBooking(replay, now()));
}

// Fetch the latest doctor schedule.
const schedules = await doctorTimetablesFresh(signal);

const schedule = schedules.find(
  (row) =>
    str(row.doc_id) === docId &&
    str(row.status).toLowerCase() === 'active',
);

if (!schedule) {
  return fail(
    409,
    'This counsellor has no available schedule.',
    'SLOT_UNAVAILABLE',
  );
}

const windows = getDoctorWindows(schedule, slot.ymd);

const firstSlots = generateWindowSlots(windows.first);
const secondSlots = generateWindowSlots(windows.second);

// Existing active bookings for this doctor on this date.
const bookedIntervals = existing
  .filter(
    (booking) =>
      str(booking.doc_id) === docId &&
      str(booking.booknewdate) === slot.ymd &&
      !isCancelledBooking(booking),
  )
  .map(bookingMinutes)
  .filter(
    (m): m is { start: number; end: number } => !!m,
  );

const isBooked = (candidate: SlotWindow) =>
  bookedIntervals.some((booking) => overlaps(booking, candidate));

// Check whether every appointment in the first window is occupied.
const firstWindowFull =
  firstSlots.length === 0 || firstSlots.every(isBooked);

// Check whether the requested appointment belongs to either window.
const isFirstWindowSlot = firstSlots.some(
  (candidate) => candidate.start === slot.minutes,
);

const isSecondWindowSlot = secondSlots.some(
  (candidate) => candidate.start === slot.minutes,
);

// First window is always allowed.
// Second window is allowed only after the first is completely booked.
if (
  !isFirstWindowSlot &&
  !(isSecondWindowSlot && firstWindowFull)
) {
  return fail(
    409,
    'This time slot is not currently available.',
    'SLOT_UNAVAILABLE',
  );
}

// Do not allow two customers to book the same appointment.
if (existing.some(sameSlot)) {
  return fail(
    409,
    'This time slot is no longer available. Please choose another.',
    'SLOT_UNAVAILABLE',
  );
}
    const tooManyBookings = await writeBlocked('booking');
    if (tooManyBookings) return tooManyBookings;
    const issue = cleanText(body.issueId, 100) || null;
    await recordWrite('booking');
    const response = await tables.create(
      'booking_appointment',
      newBookingRow({
        customerId,
        doctor,
        ymd: slot.ymd,
        startMinutes: minutes.start,
        durationMinutes: SLOT_MINUTES,
        mode,
        issue,
        language: cleanText(body.language, 50) || null,
        notes: cleanText(body.notes, 500) || null,
        timestamp: legacyTimestamp(now()),
      }),
      signal,
    );

    // Find the stored row (by returned id if the server sends one, otherwise by its content).
    const after = await bookingsFresh(signal);
    const id = insertedId(response, 'book_id');
    const created =
      (id && after.find((b) => str(b.book_id) === id)) ||
      after.filter(mine).sort((a, b) => Number(b.book_id) - Number(a.book_id))[0];
    if (!created) throw new TableApiError('Booking was not found after insert');

    // The table has no transactions: if someone else booked the same slot at the same moment,
    // the earlier row wins and this one is cancelled.
    const rival = after.find((b) => sameSlot(b) && Number(b.book_id) < Number(created.book_id) && str(b.customer_id) !== customerId);
    if (rival) {
      await tables.update(
        'booking_appointment',
        str(created.book_id),
        { status: 'Cancel', canceledby: 'User', reason: 'Slot already taken', updated_at: legacyTimestamp(now()) },
        signal,
      );
      cache.delete('booking_appointment');
      return fail(409, 'This time slot is no longer available. Please choose another.', 'SLOT_UNAVAILABLE');
    }
    
const booking = toBooking(created, now());
if (!booking) throw new TableApiError('Stored booking could not be read');

// Send notifications only after the booking is successfully saved and verified.
const doctorMobileRaw = await tables
  .readDoctorMobile(docId)
  .catch(() => null);

const doctorMobile = doctorMobileRaw
  ? normalizeDbMobile(doctorMobileRaw)
  : null;
const doctorEmail = await tables
  .readDoctorEmail(docId)
  .catch(() => null);
const managerMobile = normalizeDbMobile('9940685042');

const customerName = [
  str(user.emp_name),
  str(user.emp_lname),
].filter(Boolean).join(' ');
const patientEmail = str(user.emp_email);
const patientMobile = str(user.emp_mobile);
const doctorName = str(doctor.doc_name);
const bookingDate = str(created.booknewdate);
const bookingTime = str(created.meating_timelist);

const doctorMessage =
  `New appointment request received. Customer: ${customerName}. ` +
  `Date: ${bookingDate}. Time: ${bookingTime}. ` +
  `Please check your CecureUs EAP portal.`;

const managerMessage =
  `New appointment request. Doctor: ${doctorName}. ` +
  `Date: ${bookingDate}. Time: ${bookingTime}. ` +
  `Please check your CecureUs EAP portal.`;

// SMS failure must not undo or invalidate a saved booking.
const smsTasks: Promise<void>[] = [];

if (doctorMobile) {
  smsTasks.push(
    sendTextSms(opts.sms, doctorMobile, doctorMessage, net),
  );
}

if (managerMobile) {
  smsTasks.push(
    sendTextSms(opts.sms, managerMobile, managerMessage, net),
  );
}

// Email notifications are best-effort.
// A failed email must never invalidate a successful booking.
const emailTasks: Promise<void>[] = [];

if (doctorEmail) {
  const issueName = str(created.issuse_name);
  const meetingMode = str(created.connectoption);

  const doctorEmailContent = [
    `Hello ${doctorName},`,
    '',
    'A new counselling appointment has been booked.',
    '',
    `Patient: ${customerName}`,
    `Date: ${bookingDate}`,
    `Time: ${bookingTime}`,
    `Issue category: ${issueName}`,
    `Meeting mode: ${meetingMode}`,
    `Contact_Info:`,
    `Patient email: ${patientEmail}`,
    `Patient phone: ${patientMobile}`,
    '',
    'Please check your CecureUs EAP portal for the appointment details.',
  ].join('\n');

  emailTasks.push(
    sendBookingEmail(
      opts.brevo,
      {
        to: doctorEmail,
        subject: 'New Counselling Appointment - CECUREUS',
        text: doctorEmailContent,
      },
      net,
    ),
  );
}
// Patient confirmation email

if (patientEmail) {
  const patientEmailContent = [
    `Hello ${customerName},`,
    '',
    'Your counselling appointment has been successfully booked.',
    '',
    `Doctor: ${doctorName}`,
    `Date: ${bookingDate}`,
    `Time: ${bookingTime}`,
    `Issue category: ${str(created.issuse_name)}`,
    `Meeting mode: ${str(created.connectoption)}`,
    '',
    'Thank you for choosing CECUREUS.',
  ].join('\n');

  // Send confirmation to patient
  emailTasks.push(
    sendBookingEmail(
      opts.brevo,
      {
        to: patientEmail,
        subject: 'Appointment Confirmation - CECUREUS',
        text: patientEmailContent,
      },
      net,
    ),
  );

  // Send a copy to CECUREUS
  emailTasks.push(
    sendBookingEmail(
      opts.brevo,
      {
        to: 'wellness@cecureus.com',
        subject: 'New Appointment Booking - CECUREUS',
        text: patientEmailContent,
      },
      net,
    ),
  );
}
await Promise.allSettled([
  ...smsTasks,
  ...emailTasks,
]);

return ok(booking, 201);

  }

  async function route(
    method: string,
    path: string,
    query: URLSearchParams,
    headers: Record<string, string>,
    body: Row,
    signal?: AbortSignal,
  ): Promise<Result> {
    if (method === 'POST' && path === 'auth/otp/request') return requestOtp(body, signal);
    if (method === 'POST' && path === 'auth/register') return register(body, signal);
    if (method === 'POST' && path === 'auth/otp/verify') return verifyOtp(body, signal);

    if (method === 'GET' && path === 'issues') {
      const names = new Set<string>();
      (await doctors(signal)).filter(isActiveDoctor).forEach((d) => expertiseOf(d).forEach((n) => names.add(n)));
      return ok([...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ id: name, name })));
    }
    if (method === 'GET' && path === 'languages') return ok(LANGUAGES.map((name) => ({ id: name, name })));

    const auth = await authUser(headers, signal);
    if (!auth) return fail(401, 'Session expired', 'UNAUTHENTICATED');
    const user = auth.row;
    const empId = str(user.emp_id);

    if (method === 'POST' && path === 'auth/logout') {
      const all = await loadSessions();
      delete all[auth.token];
      await saveSessions();
      return ok(null);
    }

    // ---- profile ----
    if (method === 'GET' && path === 'me') return ok(toUser(user));
    if (method === 'PATCH' && path === 'me') {
      const firstName = cleanText(body.firstName, 50);
      const lastName = cleanText(body.lastName, 50);
      const age = body.age;
      if (!firstName) return fail(422, 'First name is required.', 'VALIDATION');
      if (age !== null && age !== undefined && (!Number.isInteger(age) || (age as number) < 18 || (age as number) > 100)) {
        return fail(422, 'Enter an age between 18 and 100.', 'INVALID_AGE');
      }
      const patch = {
        emp_name: firstName,
        emp_lname: lastName,
        emp_age: age === null || age === undefined ? '' : String(age),
        updated_at: legacyTimestamp(now()),
      };
      const tooManyEdits = await writeBlocked('profile');
      if (tooManyEdits) return tooManyEdits;
      await recordWrite('profile');
      await tables.update('employee_list', empId, patch, signal);
      const updated = { ...user, ...patch };
      employeeCache.set(empId, { at: now(), row: updated });
      return ok(toUser(updated));
    }
    if (method === 'POST' && path === 'me/deactivate') {
      const tooManyDeactivations = await writeBlocked('deactivation');
      if (tooManyDeactivations) return tooManyDeactivations;
      await recordWrite('deactivation');
      await tables.update('employee_list', empId, { status: 'DeActive', updated_at: legacyTimestamp(now()) }, signal);
      employeeCache.delete(empId);
      await dropSessionsFor(empId);
      return ok(null);
    }
    if (method === 'DELETE' && path === 'me') {
      // Deletion request: the account is switched off immediately; the team removes the data.
      const tooManyDeletions = await writeBlocked('deletion');
      if (tooManyDeletions) return tooManyDeletions;
      await recordWrite('deletion');
      await tables.update('employee_list', empId, { status: 'Cancel', updated_at: legacyTimestamp(now()) }, signal);
      employeeCache.delete(empId);
      await dropSessionsFor(empId);
      return ok(null);
    }

    // ---- counsellors ----
    if (method === 'GET' && path === 'counsellors') {
      const search = (query.get('search') ?? '').trim().toLowerCase();
      const expertise = (query.get('expertise') ?? '').trim().toLowerCase();
      const page = Math.max(1, Number(query.get('page')) || 1);
      const list = (await doctors(signal)).filter(isActiveDoctor).filter((d) => {
        const tags = expertiseOf(d).map((t) => t.toLowerCase());
        if (expertise && !tags.some((t) => t.includes(expertise))) return false;
        if (!search) return true;
        return [str(d.doc_name), str(d.doc_cityname), str(d.doc_category), str(d.doc_description)]
          .join(' ')
          .toLowerCase()
          .includes(search);
      });
      const completed = await completedCounts(signal);
      const items = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((d) => toCounsellor(d, completed.get(str(d.doc_id)) ?? null));
      return ok({ items, nextPage: page * PAGE_SIZE < list.length ? page + 1 : null });
    }
    let m = path.match(/^counsellors\/([^/]+)$/);
    if (method === 'GET' && m) {
      const d = (await doctors(signal)).find((x) => str(x.doc_id) === decodeURIComponent(m![1]) && isActiveDoctor(x));
      if (!d) return fail(404, 'Not found', 'NOT_FOUND');
      const completed = await completedCounts(signal);
      return ok(toCounsellor(d, completed.get(str(d.doc_id)) ?? null));
    }
    m = path.match(/^counsellors\/([^/]+)\/availability$/);
    if (method === 'GET' && m) {
      const id = decodeURIComponent(m[1]);
      if (!(await doctors(signal)).some((x) => str(x.doc_id) === id && isActiveDoctor(x))) {
        return fail(404, 'Not found', 'NOT_FOUND');
      }
      const from = query.get('from') ?? '';
      const to = query.get('to') ?? '';
      if (!isYmd(from) || !isYmd(to) || to < from) return fail(422, 'Invalid date range.', 'VALIDATION');
      return ok({ timezone: IST_TIMEZONE, days: await availableSlots(id, from, to, signal) });
    }

    // ---- bookings ----
    if (method === 'POST' && path === 'bookings') return createBooking(user, body, signal);
    if (method === 'GET' && path === 'bookings') {
      const items = (await bookingsFresh(signal))
        .filter((b) => str(b.customer_id) === empId)
        .map((b) => toBooking(b, now()))
        .filter((b): b is NonNullable<typeof b> => !!b)
        .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
      return ok({ items, nextPage: null });
    }
    m = path.match(/^bookings\/([^/]+)\/cancel$/);
    if (method === 'POST' && m) {
      const row = await tables.get('booking_appointment', decodeURIComponent(m[1]), signal);
      if (!row || str(row.customer_id) !== empId) return fail(404, 'Booking not found', 'NOT_FOUND');
      const booking = toBooking(row, now());
      if (!booking?.cancellable) return fail(409, 'This session can no longer be cancelled.', 'NOT_CANCELLABLE');
      const tooManyCancels = await writeBlocked('cancel');
      if (tooManyCancels) return tooManyCancels;
      await recordWrite('cancel');
      const patch = {
        status: 'Cancel',
        canceledby: 'User',
        reason: cleanText(body.reason, 250),
        updated_at: legacyTimestamp(now()),
      };
      await tables.update('booking_appointment', str(row.book_id), patch, signal);
      // Cancellation email notifications are best-effort.
const cancellationEmailTasks: Promise<void>[] = [];

const doctorEmail = await tables
  .readDoctorEmail(str(row.doc_id))
  .catch(() => null);

const patientEmail = str(user.emp_email);

const customerName = [
  str(user.emp_name),
  str(user.emp_lname),
].filter(Boolean).join(' ');

const doctorName = str(row.doc_name);
const bookingDate = str(row.booknewdate);
const bookingTime = str(row.meating_timelist);
const cancellationReason = str(patch.reason) || 'Not provided';

const cancellationContent = [
  `Hello ${customerName},`,
  '',
  'Your counselling appointment has been cancelled.',
  '',
  `Doctor: ${doctorName}`,
  `Date: ${bookingDate}`,
  `Time: ${bookingTime}`,
  `Reason: ${cancellationReason}`,
  '',
  'Thank you,',
  'CECUREUS',
].join('\n');

// 1. Notify doctor
if (doctorEmail) {
  cancellationEmailTasks.push(
    sendBookingEmail(
      opts.brevo,
      {
        to: doctorEmail,
        subject: 'Appointment Cancelled - CECUREUS',
        text: [
          `Hello ${doctorName},`,
          '',
          'A counselling appointment has been cancelled.',
          '',
          `Patient: ${customerName}`,
          `Date: ${bookingDate}`,
          `Time: ${bookingTime}`,
          `Reason: ${cancellationReason}`,
        ].join('\n'),
      },
      net,
    ),
  );
}

// 2. Notify patient
if (patientEmail) {
  cancellationEmailTasks.push(
    sendBookingEmail(
      opts.brevo,
      {
        to: patientEmail,
        subject: 'Appointment Cancellation Confirmation - CECUREUS',
        text: cancellationContent,
      },
      net,
    ),
  );
}

// 3. Notify CECUREUS
cancellationEmailTasks.push(
  sendBookingEmail(
    opts.brevo,
    {
      to: 'wellness@cecureus.com',
      subject: 'Appointment Cancellation Notice - CECUREUS',
      text: cancellationContent,
    },
    net,
  ),
);

// Email failures must not undo a successful cancellation.
await Promise.allSettled(cancellationEmailTasks);
      cache.delete('booking_appointment');
      return ok(toBooking({ ...row, ...patch }, now()));
    }

    // ---- content: no article/video/assessment tables are available yet → honest empty states ----
    if (method === 'GET' && (path === 'articles' || path === 'videos')) return ok({ items: [], nextPage: null });
    if (method === 'GET' && path === 'assessments') return ok([]);
    if (method === 'GET' && /^(articles|assessments)\/[^/]+$/.test(path)) return fail(404, 'Not found', 'NOT_FOUND');

    return fail(404, 'Not found', 'NOT_FOUND');
  }

  async function completedCounts(signal?: AbortSignal): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    try {
      for (const b of await bookingsCached(signal)) {
        if (str(b.status).toLowerCase() === 'completed') counts.set(str(b.doc_id), (counts.get(str(b.doc_id)) ?? 0) + 1);
      }
    } catch {
      // Session counts are decorative; the directory still loads without them.
    }
    return counts;
  }

  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const base = new URL(opts.baseUrl);
    const path = url.pathname.slice(base.pathname.replace(/\/+$/, '').length).replace(/^\/+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = (init.headers ?? {}) as Record<string, string>;
    let body: Row = {};
    try {
      body = init.body ? (JSON.parse(String(init.body)) as Row) : {};
    } catch {
      body = {};
    }
    let result: Result;
    try {
      result = await route(method, path, url.searchParams, headers, body, init.signal ?? undefined);
    } catch (e) {
      // Offline / timeout / cancel: rethrow so the API client reports it accurately.
      if (!(e instanceof TableApiError)) throw e;
      result = fail(502, 'Something went wrong on our side. Please try again shortly.', 'UPSTREAM_ERROR');
    }
    const responseHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (result.retryAfter) responseHeaders['Retry-After'] = String(result.retryAfter);
    return new Response(JSON.stringify(result.body), { status: result.status, headers: responseHeaders });
  }) as typeof fetch;

  return { fetch: fetchImpl };
}

export type TableBackend = ReturnType<typeof createTableBackend>;
