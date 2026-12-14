import { createRunEmail, createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900078-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-900078-001: сброс пароля переводит заблокированный логин в Active. */
export const PASSWORD_RESET_UNBLOCK = {
  caseId: CASE_ID,
  title: 'Сброс пароля переводит заблокированный логин в Active',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется на адресе ' +
          'MAIL_IMAP_USER с меткой +aa900078[-rN][-N]-<метка прогона>; "Name displayed" — "AA-900078 tech <метка прогона>"; ' +
          'на стенде форма "Forgot your password?" с вкладками Email/Phone — Email вводится во вкладке Email.',
      },
    ],
  },
  readEnv,
  /**
   * Строит Email кейса на ящике IMAP: метка aa900078, номер повтора (--repeat-each) и запасной суффикс.
   * @param repeat — Номер повтора теста (0 — первый прогон).
   * @param attempt — Номер адреса, начиная с 1.
   * @returns Адрес пользователя кейса.
   */
  buildEmail(repeat: number, attempt: number): string {
    const repeatTag = repeat > 0 ? `-r${repeat}` : '';
    const attemptTag = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900078${repeatTag}${attemptTag}`);
  },
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return { name: createRunName('AA-900078 tech'), phone: '+12025550178' };
  },
  wrongPassword: 'Wrong900078!',
  texts: {
    forgotLink: 'Forgot your password?',
    send: /^\s*Send\s*$/,
    here: 'here',
    headerPrefix: 'Reset password for',
    enterPassword: 'Enter password',
    confirmPassword: 'Confirm password',
    reset: /^\s*Reset\s*$/,
    forgotConfirmationTitle: /^Forgot Password Confirmation - EZ LYNK$/,
    resetPageTitle: /^Reset password - EZ LYNK$/,
    resetMailSubject: 'Reset Password',
    blocked: /^\s*Blocked\s*$/i,
    active: /^\s*Active\s*$/i,
    technicianPortalTitle: /^\s*technician\s*\|/i,
  },
  routes: {
    forgotPassword: '/account/forgotPassword',
    forgotConfirmation: /\/account\/forgotPasswordConfirmation/,
    customers: /\/wp\/customers(\?|$)/,
  },
  api: {
    login: '/api/account/login',
    forgot: '/api/account/resetPassword/email',
    reset: '/api/account/resetPassword',
  },
  /** Код успешного входа в readLoginCode. */
  loginOk: 'ok',
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60_000,
  mailWaitMs: 180_000,
  mailPollIntervalMs: 5_000,
  cleanupTimeoutMs: 120_000,
  testTimeoutMs: 900_000,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    forgotConfirmation:
      '3.1 Открывается страница "Forgot Password Confirmation", а на Email отправляется письмо "Reset Password".',
    resetHeader:
      '5.1 Открывается страница, заголовок которой начинается с "Reset password for " и заканчивается точным Email пользователя.',
    resetPage: '8.1 Открывается страница "Reset password".',
    passwordActive:
      '8.2 Пароль меняется на новый, а статус логина автоматически меняется с "Blocked" на "Active".',
    session:
      '12.1 Создаётся аутентифицированная сессия техника и открывается страница "Customers".',
  },
};
