/**
 * Typed endpoint functions. Paths follow docs/API_CONTRACT.md (proposed contract,
 * pending confirmation by the backend team — see BACKEND_BLOCKERS.md).
 */
import { z } from 'zod';

import type { ApiClient } from './client';
import { ApiError } from './errors';
import { getCuratedArticle, listCuratedArticles, listCuratedVideos } from '@/lib/curated-content';
import {
  articleSchema,
  articleSummarySchema,
  assessmentResultSchema,
  assessmentSchema,
  assessmentSummarySchema,
  authSessionSchema,
  availabilitySchema,
  bookingSchema,
  counsellorSchema,
  namedItemSchema,
  okSchema,
  otpRequestSchema,
  pageSchema,
  userSchema,
  videoSchema,
  type RegistrationRequest,
  type SessionMode,
} from './schemas';

export function createEndpoints(client: ApiClient) {
  return {
    auth: {
      /** Sends a sign-in code by SMS to a registered, active mobile number (E.164). */
      requestOtp: (mobile: string) =>
        client.request('auth/otp/request', otpRequestSchema, {
          method: 'POST',
          auth: false,
          body: { mobile },
          // The table backend downloads employee_list to find the number; allow for slow networks.
          timeoutMs: 30000,
        }),
      /**
       * Starts a new account: sends a code by SMS to the number in the request. The account is
       * created when that code is verified with verifyOtp, which also signs the person in.
       */
      register: (details: RegistrationRequest) =>
        client.request('auth/register', otpRequestSchema, {
          method: 'POST',
          auth: false,
          body: details,
          timeoutMs: 30000,
        }),
      /** Checks the code and opens a session (creating the account first for a new sign-up). */
      verifyOtp: (requestId: string, otp: string) =>
        client.request('auth/otp/verify', authSessionSchema, {
          method: 'POST',
          auth: false,
          body: { requestId, otp },
          // A new sign-up re-reads employee_list and inserts a row; allow for slow networks.
          timeoutMs: 45000,
        }),
      /** Request a server-generated SMS code for an existing account. */
      loginOtp: {
        request: (userId: string) =>
          client.request('auth/login/otp/request', otpRequestSchema, {
            method: 'POST',
            auth: false,
            body: { userId },
          }),
        verify: (requestId: string, otp: string) =>
          client.request('auth/login/otp/verify', authSessionSchema, {
            method: 'POST',
            auth: false,
            body: { requestId, otp },
          }),
      },
      logout: () => client.request('auth/logout', okSchema, { method: 'POST' }),
    },

    profile: {
      get: () => client.request('me', userSchema),
      update: (patch: { firstName: string; lastName: string | null; age: number | null }) =>
        client.request('me', userSchema, { method: 'PATCH', body: patch }),
      deactivate: () => client.request('me/deactivate', okSchema, { method: 'POST' }),
      requestDeletion: () => client.request('me', okSchema, { method: 'DELETE' }),
    },

    reference: {
      issues: () => client.request('issues', z.array(namedItemSchema)),
      languages: () => client.request('languages', z.array(namedItemSchema)),
    },

    counsellors: {
      list: (params: { search?: string; expertise?: string; page?: number }, signal?: AbortSignal) =>
        client.request('counsellors', pageSchema(counsellorSchema), { query: params, signal }),
      get: (id: string) => client.request(`counsellors/${encodeURIComponent(id)}`, counsellorSchema),
      availability: (id: string, from: string, to: string) =>
        client.request(`counsellors/${encodeURIComponent(id)}/availability`, availabilitySchema, {
          query: { from, to },
        }),
    },

    bookings: {
      create: (
        input: {
          counsellorId: string;
          slotStart: string;
          mode: SessionMode;
          issueId: string | null;
          language: string | null;
          notes: string | null;
        },
        idempotencyKey: string,
      ) =>
        client.request('bookings', bookingSchema, {
          method: 'POST',
          body: input,
          idempotencyKey,
          // Booking writes get a longer timeout; a timeout is retried with the same key.
          timeoutMs: 30000,
        }),
      list: (page?: number) => client.request('bookings', pageSchema(bookingSchema), { query: { page } }),
      cancel: (id: string, reason: string) =>
        client.request(`bookings/${encodeURIComponent(id)}/cancel`, bookingSchema, {
          method: 'POST',
          body: { reason },
        }),
    },

    content: {
      articles: async (params: { category?: string; search?: string; page?: number }) => {
        const result = await client.request('articles', pageSchema(articleSummarySchema), { query: params });
        return result.items.length ? result : listCuratedArticles(params);
      },
      article: async (id: string) => {
        try {
          return await client.request(`articles/${encodeURIComponent(id)}`, articleSchema);
        } catch (error) {
          const curated = error instanceof ApiError && error.kind === 'not_found' ? getCuratedArticle(id) : null;
          if (curated) return curated;
          throw error;
        }
      },
      videos: async (params: { category?: string; page?: number }) => {
        const result = await client.request('videos', pageSchema(videoSchema), { query: params });
        return result.items.length ? result : listCuratedVideos(params);
      },
    },

    assessments: {
      list: () => client.request('assessments', z.array(assessmentSummarySchema)),
      get: (id: string) => client.request(`assessments/${encodeURIComponent(id)}`, assessmentSchema),
      submit: (id: string, answers: { questionId: string; optionId: string }[]) =>
        client.request(`assessments/${encodeURIComponent(id)}/submit`, assessmentResultSchema, {
          method: 'POST',
          body: { answers },
        }),
    },
  };
}

export type Endpoints = ReturnType<typeof createEndpoints>;
