
export type ResendConfig = {
  apiKey: string | null;
  from: string;
};

export type BookingEmail = {
  to: string;
  subject: string;
  text: string;
};

export async function sendBookingEmail(
  config: ResendConfig,
  email: BookingEmail,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (!config.apiKey) {
    throw new Error('Resend API key is missing.');
  }

  if (!config.from || !email.to) {
    throw new Error('Email sender or recipient is missing.');
  }

  const response = await fetchImpl(
    'https://api.resend.com/emails',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        from: config.from,
        to: [email.to],
        subject: email.subject,
        text: email.text,
      }),
    },
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      `Resend failed (${response.status}): ${
        result.message || result.name || 'Unknown error'
      }`,
    );
  }
}
