import { FLEET_MANAGER_PORTAL_CHOOSER } from './fleetManagerPortalChooser.js';
import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-900063-001';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900063-r<повтор>[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900050).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900063-r${repeat}${suffix}`);
}

/** Значения формы "Fill in to complete the registration"; "Send replies to" — Email кейса. */
const form = {
  name: createRunName('AA-900063 tech'),
  phone: '+12025550163',
};

/**
 * Экранирует строку для подстановки в регулярное выражение.
 * @param text Исходная строка.
 * @returns Строка с экранированными спецсимволами.
 */
function buildLiteralPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/** Данные кейса AA-900063-001: "Access now" в TECHNICIAN открывает портал подтверждённого техника. */
export const CONFIRMED_TECHNICIAN_ACCESS = {
  caseId: CASE_ID,
  title:
    'Кнопка Access now в блоке TECHNICIAN открывает портал техника для подтверждённого аккаунта',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900063-r<повтор>[-N]-<метка прогона> вместо ' +
          '{{MAIL_LOCAL}}+aa900063@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP; ' +
          '"Name displayed" — "AA-900063 tech" с меткой прогона; форма "Fill in to complete the registration" ' +
          'открывается по адресу /wp/technician/create, страница выбора портала для "Access now" в FLEET MANAGER — ' +
          'по адресу /wp/onboarding.',
      },
    ],
  },
  buildEmail,
  readEnv: FLEET_MANAGER_PORTAL_CHOOSER.readEnv,
  form,
  /** Таймаут теста: регистрация, письмо по IMAP, аккаунты техника и флит-менеджера, выход и вход. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  routes: {
    onboarding: '/wp/onboarding',
    logs: '/eld/wp/logs',
    portal: '/wp/',
  },
  roles: {
    technician: 'technician',
    guestTechnician: 'technicianGuest',
    guestFleetManager: 'eldFleetManagerGuest',
  },
  /** Адрес страницы выбора портала. */
  portalChooserUrl: /\/wp\/onboarding(\?|$)/,
  /** Адрес страницы "Customers" портала техника (с параметрами сортировки). */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Заголовок портала техника с "Name displayed" аккаунта кейса (регистр задаёт CSS). */
  technicianPortalTitle: new RegExp(
    `^\\s*technician\\s*\\|\\s*${buildLiteralPattern(form.name)}\\s*$`,
    'iu',
  ),
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    portalChooser: '3.1 Открывается страница выбора портала.',
    technicianPortal: '4.1 Открывается портал техника с подтверждённым аккаунтом пользователя.',
  },
};
