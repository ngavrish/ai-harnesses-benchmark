import { createRunEmail } from './runData.w5.js';
import { RESET_PASSWORD_LINK } from './resetPasswordLink.w8.js';

const CASE_ID = 'AA-900073-001';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900073[-N]-<метка прогона>@<домен ящика IMAP>.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, поэтому адрес строится на MAIL_IMAP_USER
 * (подготовка, context/README); суффикс -N (с 2) — запасные адреса, если прежний непригоден.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес пользователя кейса.
 */
function buildEmail(attempt: number): string {
  return createRunEmail(attempt > 1 ? `aa900073-${attempt}` : 'aa900073');
}

/** Данные кейса AA-900073-001: установка нового пароля через форму "Reset password". */
export const RESET_PASSWORD_NEW = {
  caseId: CASE_ID,
  title: 'Установка нового пароля через форму "Reset password"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется, ' +
          'подтверждается и сбрасывается на адресе MAIL_IMAP_USER с меткой +aa900073[-N]-<метка прогона>; ' +
          'письмо "Reset Password" открывается отрисовкой его HTML из IMAP во вкладке браузера.',
      },
    ],
  },
  buildEmail,
  readEnv: RESET_PASSWORD_LINK.readEnv,
  /** Таймаут теста: регистрация с письмом подтверждения, письмо сброса в шагах и ещё одно в Cleanup. */
  testTimeoutMs: 720_000,
  /** Задержка app-button: клик раньше 300 мс после загрузки документа теряется. */
  buttonClickDelayMs: 300,
  resetRequest: { path: '/api/account/resetPassword', method: 'POST' },
  loginCodes: RESET_PASSWORD_LINK.loginCodes,
  texts: {
    reset: /^\s*Reset\s*$/,
    enterPassword: 'Enter password',
    confirmPassword: 'Confirm password',
    /** Заголовок документа страницы "Reset password"; при ошибке сброса стенд показывает "Issue encountered". */
    pageTitle: /^Reset password - EZ LYNK$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    form: '1.1 На странице отображаются поля "Enter password" и "Confirm password" и кнопка "Reset".',
    resetPage: '3.1 Открывается страница "Reset password".',
    newPassword: '3.2 Пароль логина меняется на введённый новый пароль.',
  },
};
