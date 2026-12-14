import { createRunEmail, createRunName } from './runData.js';
import { TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL } from './technicianSupportedVehiclesSwitchPortal.js';

const CASE_ID = 'AA-900064-009';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900064-009-r<повтор>[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900064-001).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900064-009-r${repeat}${suffix}`);
}

/** Данные кейса AA-900064-009: кнопка 9dot в верхнем меню страницы "Balance History" портала техника. */
export const TECHNICIAN_BALANCE_HISTORY_SWITCH_PORTAL = {
  caseId: CASE_ID,
  title: 'Кнопка 9dot отображается на странице Balance History портала техника',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900064-009-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900064@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP; ' +
          '"Name displayed" — "AA-900064 tech" с меткой прогона; форма "Fill in to complete the registration" ' +
          'открывается по адресу /wp/technician/create; техник готовится в отдельном контексте браузера, ' +
          'затем входит в контексте теста ("Access now" в TECHNICIAN открывает "Customers").',
      },
    ],
  },
  buildEmail,
  readEnv: TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL.readEnv,
  /** Значения формы "Fill in to complete the registration"; "Send replies to" — Email кейса. */
  form: {
    name: createRunName('AA-900064 tech'),
    phone: '+12025550164',
  },
  /** Таймаут теста: регистрация, письмо по IMAP, аккаунт техника, выход и вход. */
  testTimeoutMs: TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL.testTimeoutMs,
  /** Ожидание загрузки страниц портала. */
  pageLoadTimeoutMs: TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL.pageLoadTimeoutMs,
  routes: {
    ...TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL.routes,
    /** Страница "Balance History" (пункт выпадающего меню баланса в верхнем меню). */
    balanceReport: '/wp/balanceReport',
  },
  /** Адрес страницы "Balance History" портала техника. */
  balanceHistoryUrl: /\/wp\/balanceReport(\?|$)/,
  /** Тексты навигации портала техника. */
  texts: {
    /** Начало подсказки (title) баланса компании в верхнем меню. */
    balanceTitlePrefix: 'Your company balance',
    /** Пункт выпадающего меню баланса, открывающий страницу "Balance History". */
    balanceHistory: 'Balance history',
  },
  /** Иконка кнопки 9dot в верхнем меню. */
  nineDotIcon: TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL.nineDotIcon,
  /** Пункт Expected results; номер пункта входит в название шага проверки. */
  expected: {
    nineDot: '1.1 На странице "Balance History" в верхнем меню отображается кнопка 9dot.',
  },
};
