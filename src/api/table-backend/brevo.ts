
export type BrevoConfig = {
  apiKey: string | null;
  senderEmail: string;
  senderName: string;
};

export type BookingEmail = {
  to: string;
  subject: string;
  text: string;
};

export async function sendBookingEmail(
  config: BrevoConfig,
  email: BookingEmail,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (!config.apiKey) {
    throw new Error('Brevo API key is missing.');
  }

  if (!config.senderEmail || !email.to) {
    throw new Error('Sender or recipient email is missing.');
  }

  const response = await fetchImpl(
    'https://api.brevo.com/v3/smtp/email',
    {
      method: 'POST',
      headers: {
        'api-key': config.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: config.senderName,
          email: config.senderEmail,
        },
        to: [
          {
            email: email.to,
          },
        ],
        subject: email.subject,
        textContent: email.text,
      }),
    },
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      `Brevo failed (${response.status}): ${
        result.message || 'Unknown error'
      }`,
    );
  }
}
export async function sendEmailOtp(
  config: BrevoConfig,
  email: string,
  otp: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (!config.apiKey) {
    throw new Error('Brevo API key is missing.');
  }

  if (!config.senderEmail || !email) {
    throw new Error('Sender or recipient email is missing.');
  }

  const response = await fetchImpl(
    'https://api.brevo.com/v3/smtp/email',
    {
      method: 'POST',
      headers: {
        'api-key': config.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: config.senderName,
          email: config.senderEmail,
        },
        to: [{ email }],
        subject: 'CECUREUS Email Verification',
        textContent: [
          'Hello,',
          '',
          'Your CECUREUS email verification code is:',
          '',
          otp,
          '',
          'This code expires in 10 minutes.',
          'Do not share this code with anyone.',
          '',
          'CECUREUS Team',
        ].join('\n'),
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`Brevo email delivery failed (${response.status}).`);
  }
}