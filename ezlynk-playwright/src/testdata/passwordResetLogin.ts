import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-900074-001';

/** Данные кейса AA-900074-001: вход с новым паролем и отказ для старого пароля после сброса. */
export const PASSWORD_RESET_LOGIN = {
  caseId: CASE_ID,
  title: 'Вход с новым паролем и отказ для старого пароля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется на адресе ' +
          'MAIL_IMAP_USER с меткой +aa900074[-rN][-N]-<метка прогона>; "Name displayed" — "AA-900074 tech <метка прогона>"; ' +
          'на стенде форма "Forgot your password?" с вкладками Email/Phone — Email вводится во вкладке Email.',
      },
    ],
  },
  /**
   * Строит Email кейса на ящике IMAP: метка aa900074, номер повтора (--repeat-each) и запасной суффикс.
   * @param repeat — Номер повтора теста (0 — первый прогон).
   * @param attempt — Номер адреса, начиная с 1.
   * @returns Адрес пользователя кейса.
   */
  buildEmail(repeat: number, attempt: number): string {
    const repeatTag = repeat > 0 ? `-r${repeat}` : '';
    const attemptTag = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900074${repeatTag}${attemptTag}`);
  },
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return { name: createRunName('AA-900074 tech'), phone: '+12025550174' };
  },
  texts: {
    loginError: 'Please check your email address and password',
    technicianPortalTitle: /^\s*technician\s*\|/i,
  },
  routes: {
    login: /\/account\/login(\?|$)/,
    customers: /\/wp\/customers(\?|$)/,
  },
  api: {
    login: '/api/account/login',
  },
  /** Cookie сессии: после сброса пароля удаляется только она (SignHistory хранит выбранный портал). */
  sessionCookie: 'SessionAccessToken',
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    noSession: '3.1 Аутентифицированная сессия не создаётся.',
    loginError: '3.2 Отображается ошибка "Please check your email address and password".',
    session: '5.1 Создаётся аутентифицированная сессия техника и открывается страница "Customers".',
  },
};
