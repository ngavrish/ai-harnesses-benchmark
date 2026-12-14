import { loadConfig } from '../config.js';
import { createCaseMetadata, formatChecklistTitle } from '../reporting/traceability.js';

const config = loadConfig();
const rejectedCase = 'AA-900013-003';

/** Environment decisions and generated inputs stay outside executable UI scenarios. */
export const LOGIN_DATA = {
  skipWeb: !process.env.WEB_BASE_URL,
  skipPositive:
    process.env.WEB_RUN_POSITIVE_LOGIN !== 'true' ||
    !config.webUserEmail ||
    !config.webUserPassword,
  positiveSkipReason:
    'Requires WEB_RUN_POSITIVE_LOGIN=true and a verified, dedicated WEB_USER_EMAIL/WEB_USER_PASSWORD',
  positiveEmail: config.webUserEmail ?? '',
  positivePassword: config.webUserPassword ?? '',
  invalidEmail: 'qa@example.invalid',
  invalidPassword: 'not-a-real-password',
  dummyPassword: 'dummy-password',
  overlongEmail: 'x'.repeat(255),
  paddedEmail: '  qa@example.invalid  ',
  maximumEmailLength: 254,
  requiredMessage: 'This field is required',
  withErrorClass: /with-error/,
  request: { method: 'POST', pathname: '/api/account/login' },
  rejectedResponse: {
    message: 'Please check your email address and password',
    error: '401.0.10',
    fieldRef: '',
    localizedDescription: null,
  },
  requestBodyKeys: ['applicationMode', 'email', 'password'],
  tokenHeader: 'x-xsrf-token',
  tokenPattern: /\S+/,
  errorIconSource: /error-info-icon\.svg$/,
  loginUrl: /\/account\/login$/,
  recoveryUrl: /\/account\/forgotPassword$/,
  signUpUrl: /\/account\/signUp$/,
  emulationUrl: /\/account\/demo$/,
  acceptedStatusMessage: 'login API should accept the dedicated account',
};

export const LOGIN_CASES = {
  controls: process.env.WEB_CASE_ID
    ? createCaseMetadata(process.env.WEB_CASE_ID)
    : { tag: ['@unmapped'] },
  rejectedTitle: formatChecklistTitle(
    rejectedCase,
    'AA-900013-003 unknown email shows the credential tooltip without authenticating',
  ),
  rejectedDetails: {
    ...createCaseMetadata(rejectedCase, 'direct'),
    annotation: [
      ...createCaseMetadata(rejectedCase, 'direct').annotation,
      { type: 'sourceCheckpoints', description: '1.1, 3.1, 3.2, 4.1' },
    ],
  },
};
