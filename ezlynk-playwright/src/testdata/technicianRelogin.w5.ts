import { createRunEmail } from './runData.w5.js';
const CASE_ID = 'AA-900015-001';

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
 * Строит Email техника кейса через createRunEmail: {{MAIL_LOCAL}}+aa900015[-rR][-N]-<метка прогона>
 * на домене ящика IMAP (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP). Метка прогона одна
 * на воркер, поэтому повторы теста (repeat-each, retry) различаются суффиксом -rR и каждый регистрирует
 * своего техника. Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @param repeat — Номер повтора теста в воркере (0 — без суффикса).
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number, repeat = 0): string {
  const repeatSuffix = repeat > 0 ? `-r${repeat}` : '';
  const attemptSuffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900015${repeatSuffix}${attemptSuffix}`);
}

/** Данные кейса AA-900015-001: повторный вход техника открывает ранее выбранный портал и "Customers". */
export const TECHNICIAN_RELOGIN = {
  caseId: CASE_ID,
  title: 'Повторный вход техника открывает ранее выбранный портал и страницу "Customers"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник кейса регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900015[-rR][-N]-<метка прогона> (createRunEmail).',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Таймаут теста: регистрация техника, письмо подтверждения, регистрационная форма и повторный вход. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц портала и страницы входа. */
  pageLoadTimeoutMs: 60_000,
  routes: {
    login: '/account/login',
    portal: '/wp/',
    customers: '/wp/customers',
  },
  form: {
    name: 'AA-900015 tech',
    phone: '+12025550115',
  },
  texts: {
    loginHeader: /log in to ez lynk/i,
    logOut: 'Log out',
    gotIt: 'Got it!',
    fleetManager: 'Fleet Manager',
  },
  /** Адрес страницы "Customers" портала техника (с параметрами сортировки). */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Заголовок портала техника: " technician | <Name displayed> ". */
  technicianPortalTitle: /^\s*technician\s*\|/i,
  /** Класс активного пункта боковой панели. */
  activeLinkClass: /\bactive\b/,
  /** Алиас роли аккаунта Fleet Manager (eldFleetManager...). */
  fleetManagerRole: /^eldFleetManager/,
  /** Запрещённые пункты меню 9dot: создание аккаунта администратора или сотрудника поддержки. */
  forbiddenPortals: /admin|support/i,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    customers: '3.1 Открывается ранее выбранный портал техника и страница "Customers".',
    nineDot: '3.2 В верхней правой части страницы отображается иконка 9dot.',
    mainCompany:
      '4.1 В меню 9dot доступно действие самостоятельного создания аккаунта main company.',
    noAdminSupport:
      '4.2 В меню 9dot отсутствуют действия создания аккаунта администратора или сотрудника поддержки.',
  },
};
