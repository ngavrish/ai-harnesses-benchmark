import { readRunTag } from './runData.w5.js';
const CASE_ID = 'AA-900072-001';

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

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900072[-N]-<метка прогона>@{{MAIL_DOMAIN}}.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, поэтому локальная часть и домен
 * берутся из MAIL_IMAP_USER — адреса с «+меткой» на нём приходят в тот же ящик (подготовка, context/README).
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии; метка прогона — по context/README.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес пользователя кейса.
 */
function buildEmail(attempt: number): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  const suffix = attempt > 1 ? `-${attempt}` : '';
  const variant = readRunTag();
  return `${local}+aa900072${suffix}-${variant}@${domain}`;
}

/** Данные кейса AA-900072-001: переход к форме нового пароля по ссылке "here" из письма "Reset Password". */
export const RESET_PASSWORD_LINK = {
  caseId: CASE_ID,
  title: 'Переход к форме нового пароля по ссылке из письма "Reset Password"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется, ' +
          'подтверждается и сбрасывается на адресе MAIL_IMAP_USER с меткой +aa900072[-N]-<метка прогона>; ' +
          'письмо открывается отрисовкой его HTML из IMAP во вкладке браузера.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Сколько адресов перебирать в поисках пригодного. */
  maxEmailAttempts: 10,
  /** Таймаут теста: возможная регистрация с письмом подтверждения и письмо сброса пароля. */
  testTimeoutMs: 480_000,
  routes: {
    login: '/account/login',
    forgotPassword: '/account/forgotPassword',
    resetPassword: '/account/resetPassword',
  },
  forgotRequest: { path: '/api/account/resetPassword/email', method: 'POST' },
  /** Коды ответа POST /api/account/login (тело error). */
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  texts: {
    send: /^\s*Send\s*$/,
    here: 'here',
    headerPrefix: 'Reset password for',
  },
  resetMail: {
    subject: 'Reset Password',
    waitMs: 150_000,
    pollIntervalMs: 10_000,
    lookbackMs: 24 * 60 * 60 * 1000,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    hereLink: '1.1 В письме "Reset Password" отображается ссылка "here".',
    header:
      '2.1 Открывается страница, заголовок которой начинается с "Reset password for " и заканчивается точным Email пользователя.',
  },
};
