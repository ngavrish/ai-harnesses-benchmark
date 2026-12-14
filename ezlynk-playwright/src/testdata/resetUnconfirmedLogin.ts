import { createRunEmail } from './runData.js';
import { RESET_PASSWORD_LINK } from './resetPasswordLink.js';
import { RESET_PASSWORD_NEW } from './resetPasswordNew.js';

const CASE_ID = 'AA-900079-001';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900079[-N]-<метка прогона>@<домен ящика IMAP>.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, поэтому адрес строится на MAIL_IMAP_USER
 * (подготовка, context/README); суффикс -N (с 2) — запасные адреса, как в Cleanup кейса.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес пользователя кейса.
 */
function buildEmail(attempt: number): string {
  return createRunEmail(attempt > 1 ? `aa900079-${attempt}` : 'aa900079');
}

/** Данные кейса AA-900079-001: сброс пароля подтверждает неподтверждённый логин. */
export const RESET_UNCONFIRMED_LOGIN = {
  caseId: CASE_ID,
  title: 'Сброс пароля подтверждает неподтверждённый логин',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900079[-N]-<метка прогона>; письмо "Reset Password" ' +
          'открывается отрисовкой его HTML из IMAP во вкладке браузера.',
      },
    ],
  },
  buildEmail,
  readEnv: RESET_PASSWORD_LINK.readEnv,
  maxEmailAttempts: RESET_PASSWORD_LINK.maxEmailAttempts,
  /** Таймаут теста: регистрация логина и письмо "Reset Password" по IMAP. */
  testTimeoutMs: 480_000,
  routes: RESET_PASSWORD_LINK.routes,
  loginCodes: RESET_PASSWORD_LINK.loginCodes,
  loginRequestPath: '/api/account/login',
  /** Тема письма сброса пароля (письма ищутся по ней и адресату). */
  resetMailSubject: new RegExp(`^\\s*${RESET_PASSWORD_LINK.resetMail.subject}\\s*$`, 'i'),
  /** Запрос, отвечающий 200 только аутентифицированной сессии. */
  sessionRequest: { path: '/api/web-application/operation/info', method: 'GET' },
  sessionOkStatus: 200,
  /** Адрес портала после успешного входа. */
  authenticatedUrl: /\/wp\//,
  /** Сколько ждать кнопку "Log out" страницы выбора портала в Cleanup. */
  logOutWaitMs: 15_000,
  texts: {
    logOut: 'Log out',
    forgotLink: 'Forgot your password?',
    loginTitle: /^Log in - EZ LYNK$/,
    forgotTitle: /^Forgot your password\? - EZ LYNK$/,
    forgotConfirmationTitle: /^Forgot Password Confirmation - EZ LYNK$/,
    resetPageTitle: RESET_PASSWORD_NEW.texts.pageTitle,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    forgotConfirmation:
      '3.1 Открывается страница "Forgot Password Confirmation", а на Email отправляется письмо "Reset Password".',
    resetHeader:
      '5.1 Открывается страница, заголовок которой начинается с "Reset password for " и заканчивается точным Email пользователя.',
    resetPage: '8.1 Открывается страница "Reset password".',
    passwordChanged: '8.2 Пароль меняется на новый, а логин становится подтверждённым.',
    session: '12.1 Создаётся аутентифицированная сессия пользователя с новым паролем.',
  },
};
