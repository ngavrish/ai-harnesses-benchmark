import { CONFIRMED_TECHNICIAN_ACCESS } from './confirmedTechnicianAccess.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900063-002';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900063-fm-r<повтор>[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900063-001).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900063-fm-r${repeat}${suffix}`);
}

/** Данные кейса AA-900063-002: "Access now" в FLEET MANAGER открывает портал подтверждённого флит-менеджера. */
export const CONFIRMED_FLEET_MANAGER_ACCESS = {
  caseId: CASE_ID,
  title:
    'Кнопка Access now в блоке FLEET MANAGER открывает портал флит-менеджера для подтверждённого аккаунта',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900063-fm-r<повтор>[-N]-<метка прогона> вместо ' +
          '{{MAIL_LOCAL}}+aa900063@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP; ' +
          '"Name displayed" — "AA-900063 tech" с меткой прогона; форма "Fill in to complete the registration" ' +
          'открывается по адресу /wp/technician/create, страница выбора портала для "Access now" в FLEET MANAGER — ' +
          'по адресу /wp/onboarding.',
      },
    ],
  },
  buildEmail,
  readEnv: CONFIRMED_TECHNICIAN_ACCESS.readEnv,
  testTimeoutMs: CONFIRMED_TECHNICIAN_ACCESS.testTimeoutMs,
  pageLoadTimeoutMs: CONFIRMED_TECHNICIAN_ACCESS.pageLoadTimeoutMs,
  /** Начало алиаса роли аккаунта флит-менеджера (eldFleetManager, eldFleetManagerGuest). */
  fleetManagerRolePrefix: 'eldFleetManager',
  /** Адрес страницы "Logs" портала флит-менеджера (с параметрами сортировки). */
  logsUrl: /\/eld\/wp\/logs(\?|$)/,
  /** Заголовок портала флит-менеджера (регистр задаёт CSS). */
  fleetManagerPortalTitle: /^\s*fleet manager\s*$/iu,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    portalChooser: CONFIRMED_TECHNICIAN_ACCESS.expected.portalChooser,
    fleetManagerPortal:
      '4.1 Открывается портал флит-менеджера с подтверждённым аккаунтом пользователя.',
  },
};
