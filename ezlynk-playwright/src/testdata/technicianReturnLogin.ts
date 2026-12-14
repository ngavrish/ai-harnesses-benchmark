import { TECHNICIAN_RELOGIN } from './technicianRelogin.js';
import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-900056-001';

/**
 * Строит Email техника кейса: {{MAIL_LOCAL}}+aa900056-tech[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900015/AA-900050).
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900056-tech${suffix}`);
}

/** Данные кейса AA-900056-001: повторный вход техника открывает портал техника без онбординга. */
export const TECHNICIAN_RETURN_LOGIN = {
  caseId: CASE_ID,
  title: 'Повторный вход техника в браузере открывает портал техника без онбординга',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин техника регистрируется на адресе MAIL_IMAP_USER с меткой +aa900056-tech[-N]-<метка прогона>: ' +
          'письма стенда на MAIL_DOMAIN не приходят в ящик IMAP; "Name displayed" — "AA-900056 tech" с меткой прогона.',
      },
    ],
  },
  buildEmail,
  readEnv: TECHNICIAN_RELOGIN.readEnv,
  /** Таймаут теста: регистрация техника, письмо подтверждения, регистрационная форма и повторный вход. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  routes: {
    login: '/account/login',
    onboarding: '/wp/onboarding',
  },
  /** Значения формы "Fill in to complete the registration"; "Send replies to" — Email кейса. */
  form: {
    name: createRunName('AA-900056 tech'),
    phone: '+12025550156',
  },
  texts: {
    loginHeader: /log in to ez lynk/i,
  },
  /** Адрес страницы выбора портала. */
  onboardingUrl: /\/wp\/onboarding(\?|$)/,
  /** Адрес страницы "Customers" портала техника (с параметрами сортировки). */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Заголовок портала техника: " technician | <Name displayed> ". */
  technicianPortalTitle: /^\s*technician\s*\|/i,
  /** Класс активного пункта боковой панели. */
  activeLinkClass: /\bactive\b/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    noChooser: '3.1 Страница выбора портала не отображается.',
    customers: '3.2 Открывается ранее выбранный портал техника на странице "Customers".',
  },
};
