import { FLEET_MANAGER_PORTAL_CHOOSER } from './fleetManagerPortalChooser.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900065-001';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900065-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Гостевые аккаунты не удаляются, поэтому каждому прогону нужен новый логин; письма стенда на MAIL_DOMAIN
 * не доходят до ящика IMAP — та же подстановка, что в AA-900050/AA-900063/AA-900064.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900065-r${repeat}${suffix}`);
}

/** Данные кейса AA-900065-001: с "Customers" портала техника 9dot переключает на портал флит-менеджера. */
export const GUEST_TECHNICIAN_FLEET_SWITCH = {
  caseId: CASE_ID,
  title: 'Со страницы Customers портала техника доступно переключение на портал флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900065-r<повтор>[-N]-<метка прогона> вместо ' +
          '{{MAIL_LOCAL}}+aa900065@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, ' +
          'а гостевые аккаунты не удаляются; регистрация и подтверждение — в отдельном контексте браузера, ' +
          '"Access now" в FLEET MANAGER и 9dot "Technician" — в контексте теста.',
      },
    ],
  },
  buildEmail,
  readEnv: FLEET_MANAGER_PORTAL_CHOOSER.readEnv,
  /** Таймаут теста: регистрация, письмо по IMAP, вход и три переключения портала. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц и порталов стенда. */
  pageLoadTimeoutMs: FLEET_MANAGER_PORTAL_CHOOSER.pageLoadTimeoutMs,
  routes: {
    onboarding: FLEET_MANAGER_PORTAL_CHOOSER.routes.onboarding,
    logs: FLEET_MANAGER_PORTAL_CHOOSER.routes.logs,
  },
  roles: {
    guestFleetManager: 'eldFleetManagerGuest',
    guestTechnician: 'technicianGuest',
  },
  /** Адрес страницы "Customers" портала техника (с параметрами сортировки). */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Адрес страницы "Logs" портала флит-менеджера (с параметрами сортировки). */
  logsUrl: /\/eld\/wp\/logs(\?|$)/,
  /** Заголовок портала флит-менеджера (регистр задаёт CSS). */
  fleetManagerPortalTitle: /^\s*fleet manager\s*$/iu,
  texts: {
    menuTitle: /^\s*Applications\s*$/,
    technician: /^\s*Technician\s*$/,
    fleetManager: /^\s*Fleet Manager\s*$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    menuOpened: '1.1 Открывается меню переключения между порталами.',
    fleetManagerOption: '1.2 В меню доступна опция "Fleet Manager".',
    fleetManagerPortal: '2.1 Открывается портал флит-менеджера.',
  },
};
