import { createRunEmail, createRunName } from './runData.js';
import { TECHNICIAN_CUSTOMERS_SWITCH_PORTAL } from './technicianCustomersSwitchPortal.js';

const CASE_ID = 'AA-900064-002';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900064-002-r<повтор>[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900064-001).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900064-002-r${repeat}${suffix}`);
}

/** Данные кейса AA-900064-002: кнопка 9dot в верхнем меню страницы "ECU Profiles" портала техника. */
export const TECHNICIAN_ECU_PROFILES_SWITCH_PORTAL = {
  caseId: CASE_ID,
  title: 'Кнопка 9dot отображается на странице ECU Profiles портала техника',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900064-002-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900064@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP; ' +
          '"Name displayed" — "AA-900064 tech" с меткой прогона; форма "Fill in to complete the registration" ' +
          'открывается по адресу /wp/technician/create; техник готовится в отдельном контексте браузера, ' +
          'затем входит в контексте теста ("Access now" в TECHNICIAN открывает "Customers").',
      },
    ],
  },
  buildEmail,
  readEnv: TECHNICIAN_CUSTOMERS_SWITCH_PORTAL.readEnv,
  /** Значения формы "Fill in to complete the registration"; "Send replies to" — Email кейса. */
  form: {
    name: createRunName('AA-900064 tech'),
    phone: '+12025550164',
  },
  /** Таймаут теста: регистрация, письмо по IMAP, аккаунт техника, выход и вход. */
  testTimeoutMs: TECHNICIAN_CUSTOMERS_SWITCH_PORTAL.testTimeoutMs,
  routes: {
    ...TECHNICIAN_CUSTOMERS_SWITCH_PORTAL.routes,
    /** Пункт "ECU Profiles" боковой навигации портала техника (вкладка PUBLIC). */
    ecuProfiles: '/wp/ecuProfile/list/public',
  },
  /** Адрес страницы "ECU Profiles" портала техника (с параметрами сортировки). */
  ecuProfilesUrl: /\/wp\/ecuProfile\/list\/public(\?|$)/,
  /** Иконка кнопки 9dot в верхнем меню. */
  nineDotIcon: TECHNICIAN_CUSTOMERS_SWITCH_PORTAL.nineDotIcon,
  /** Пункт Expected results; номер пункта входит в название шага проверки. */
  expected: {
    nineDot: '1.1 На странице "ECU Profiles" в верхнем меню отображается кнопка 9dot.',
  },
};
