export const MOBILE_AUTH = {
  password: 'android-qa-fake-password-sentinel',
  email: 'qa@example.invalid',
  invalidEmail: 'invalid',
  invalidEmails: ['', 'not-an-email', 'qa@', '@example.invalid', 'qa example@example.invalid'],
  boundaryEmails: [
    ['whitespace only', '   '],
    ['overlong without domain', 'x'.repeat(255)],
  ],
  errors: {
    emailFormat: 'Please check email format',
    password: 'Please check password',
    unknownAccount: 'Please check email',
  },
  loginLabel: 'Log In',
  recoveryLabel: 'Done',
  connectionError: /text="[^"]*(?:internet|network|connection|offline|connect)[^"]*"/i,
} as const;
