export const REGISTRATION = {
  missingConfigurationMessage: 'Needs QA SMTP routed to MAILPIT_BASE_URL and a TEST_EMAIL_DOMAIN',
  missingWebMessage: 'Set WEB_BASE_URL',
  newLogin001: {
    id: 'AA-900002-001',
    title:
      'AA-900002-001 registration legal wizard creates an unconfirmed login and delivers confirmation',
  },
  newLogin002: {
    id: 'AA-900002-002',
    title:
      'AA-900002-002 registration legal wizard creates an unconfirmed login and delivers confirmation',
  },
  repeatedLogin001: {
    id: 'AA-900005-001',
    title:
      'AA-900005-001 registration legal wizard creates an unconfirmed login and delivers confirmation',
  },
  repeatedLogin002: {
    id: 'AA-900005-002',
    title:
      'AA-900005-002 registration legal wizard creates an unconfirmed login and delivers confirmation',
  },
  confirmation001: {
    id: 'AA-900008-001',
    title: 'AA-900008-001 confirmation opens welcome on the registration origin',
  },
  confirmation002: {
    id: 'AA-900010-001',
    title: 'AA-900010-001 confirmation opens welcome on the registration origin',
  },
  resend: {
    id: 'AA-900004-001',
    title:
      'AA-900004-001 Resend Link delivers one additional confirmation without activating login',
    additionalMessages: 1,
    subject: 'Confirm your EZ LYNK login',
  },
  duplicateEmail: {
    id: 'AA-900006-001',
    title: 'AA-900006-001 confirmed ordinary-user variant rejects duplicate email',
    message: 'This email is already taken',
  },
  responses: {
    unconfirmedRegistration: {
      minimumStatus: 400,
      maximumStatus: 500,
      message: 'confirm your email',
    },
    unconfirmed: { ok: false },
    confirmed: { ok: true },
    resentUnconfirmed: { ok: false, message: 'confirm your email' },
  },
  validation: {
    email: 'qa@example.invalid',
    password: 'not-a-real-password',
    requiredEmail: 'Please enter your email',
    requiredPassword: 'Please enter the password',
    requiredConfirmation: 'Please enter the confirmation password',
    hiddenLegalDocuments: 0,
    requestsBeforeFinalAcceptance: 0,
    registrationRequest: { method: 'POST', pathname: '/api/account/signUp' },
  },
} as const;
