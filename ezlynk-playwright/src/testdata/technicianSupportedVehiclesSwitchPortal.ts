import { createRunEmail, createRunName } from './runData.js';
import { TECHNICIAN_CUSTOMERS_SWITCH_PORTAL } from './technicianCustomersSwitchPortal.js';

const CASE_ID = 'AA-900064-008';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900064-008-r<повтор>[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900064-001).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900064-008-r${repeat}${suffix}`);
}

/** Данные кейса AA-900064-008: кнопка 9dot в верхнем меню страницы "Supported Vehicles" портала техника. */
export const TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL = {
  caseId: CASE_ID,
  title: 'Кнопка 9dot отображается на странице Supported Vehicles портала техника',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900064-008-r<повтор>[-N]-<метка прогона> ' +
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
  /** Ожидание загрузки страниц портала. */
  pageLoadTimeoutMs: TECHNICIAN_CUSTOMERS_SWITCH_PORTAL.pageLoadTimeoutMs,
  routes: {
    ...TECHNICIAN_CUSTOMERS_SWITCH_PORTAL.routes,
    /** Страница "Supported Vehicles" (пункт группы "Help" боковой навигации). */
    supportedVehicles: '/wp/Help/SupportedVehicles',
  },
  api: {
    /** Список клиентов стартовой страницы "Customers". */
    customerList: '/api/Customer/list',
  },
  /** Адрес страницы "Supported Vehicles" портала техника. */
  supportedVehiclesUrl: /\/wp\/Help\/SupportedVehicles(\?|$)/,
  /** Тексты боковой навигации портала техника. */
  texts: {
    /** Кнопка группы "Help". */
    help: /^\s*Help\b/,
    /** Пункт группы "Help", открывающий страницу "Supported Vehicles". */
    supportedVehicles: 'Supported Vehicles',
  },
  /** Иконка кнопки 9dot в верхнем меню. */
  nineDotIcon: TECHNICIAN_CUSTOMERS_SWITCH_PORTAL.nineDotIcon,
  /** Пункт Expected results; номер пункта входит в название шага проверки. */
  expected: {
    nineDot: '1.1 На странице "Supported Vehicles" в верхнем меню отображается кнопка 9dot.',
  },
};
