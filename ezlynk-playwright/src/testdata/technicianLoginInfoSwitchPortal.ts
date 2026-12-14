import { createRunEmail, createRunName } from './runData.js';
import { TECHNICIAN_BALANCE_HISTORY_SWITCH_PORTAL } from './technicianBalanceHistorySwitchPortal.js';

const CASE_ID = 'AA-900064-010';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900064-010-r<повтор>[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900064-001).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900064-010-r${repeat}${suffix}`);
}

/** Данные кейса AA-900064-010: кнопка 9dot в верхнем меню страницы "Login Information" портала техника. */
export const TECHNICIAN_LOGIN_INFO_SWITCH_PORTAL = {
  caseId: CASE_ID,
  title: 'Кнопка 9dot отображается на странице Login Information портала техника',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900064-010-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900064@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP; ' +
          '"Name displayed" — "AA-900064 tech" с меткой прогона; форма "Fill in to complete the registration" ' +
          'открывается по адресу /wp/technician/create; техник готовится в отдельном контексте браузера, ' +
          'затем входит в контексте теста ("Access now" в TECHNICIAN открывает "Customers").',
      },
    ],
  },
  buildEmail,
  readEnv: TECHNICIAN_BALANCE_HISTORY_SWITCH_PORTAL.readEnv,
  /** Значения формы "Fill in to complete the registration"; "Send replies to" — Email кейса. */
  form: {
    name: createRunName('AA-900064 tech'),
    phone: '+12025550164',
  },
  /** Таймаут теста: регистрация, письмо по IMAP, аккаунт техника, выход и вход. */
  testTimeoutMs: TECHNICIAN_BALANCE_HISTORY_SWITCH_PORTAL.testTimeoutMs,
  /** Ожидание загрузки страниц портала. */
  pageLoadTimeoutMs: TECHNICIAN_BALANCE_HISTORY_SWITCH_PORTAL.pageLoadTimeoutMs,
  routes: {
    ...TECHNICIAN_BALANCE_HISTORY_SWITCH_PORTAL.routes,
    /** Страница "Login Information" (пункт меню профиля пользователя в верхнем меню). */
    loginInfo: '/wp/loginInfo',
  },
  /** Адрес страницы "Login Information" портала техника. */
  loginInfoUrl: /\/wp\/loginInfo(\?|$)/,
  /** Тексты навигации портала техника. */
  texts: {
    /** Пункт меню профиля пользователя, открывающий страницу "Login Information". */
    loginInfo: 'Login info',
  },
  /** Иконка кнопки 9dot в верхнем меню. */
  nineDotIcon: TECHNICIAN_BALANCE_HISTORY_SWITCH_PORTAL.nineDotIcon,
  /** Пункт Expected results; номер пункта входит в название шага проверки. */
  expected: {
    nineDot: '1.1 На странице "Login Information" в верхнем меню отображается кнопка 9dot.',
  },
};
