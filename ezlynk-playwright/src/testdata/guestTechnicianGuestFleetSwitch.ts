import { GUEST_TECHNICIAN_NO_FLEET_SWITCH } from './guestTechnicianNoFleetSwitch.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900066-002';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900066-2-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Гостевые аккаунты техника и флит-менеджера не удаляются, поэтому каждому прогону нужен новый логин.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900066-2-r${repeat}${suffix}`);
}

/** Данные кейса AA-900066-002: гостевой техник с гостевым аккаунтом флит-менеджера переключается в портал FM. */
export const GUEST_TECHNICIAN_GUEST_FLEET_SWITCH = {
  caseId: CASE_ID,
  title:
    'Гостевой техник с гостевым аккаунтом флит-менеджера переключается через 9dot в портал флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900066-2-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900066-2@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик ' +
          'IMAP, а гостевые аккаунты не удаляются; регистрация, подтверждение и "Access now" в FLEET MANAGER — ' +
          'в отдельном контексте браузера, повторный вход и "Access now" в TECHNICIAN — в контексте теста.',
      },
    ],
  },
  buildEmail,
  readEnv: GUEST_TECHNICIAN_NO_FLEET_SWITCH.readEnv,
  testTimeoutMs: GUEST_TECHNICIAN_NO_FLEET_SWITCH.testTimeoutMs,
  pageLoadTimeoutMs: GUEST_TECHNICIAN_NO_FLEET_SWITCH.pageLoadTimeoutMs,
  routes: GUEST_TECHNICIAN_NO_FLEET_SWITCH.routes,
  roles: {
    guestTechnician: 'technicianGuest',
    guestFleetManager: 'eldFleetManagerGuest',
  },
  customersUrl: GUEST_TECHNICIAN_NO_FLEET_SWITCH.customersUrl,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    fleetManagerOption: '1.1 В меню доступна опция "Fleet Manager".',
    fleetManagerPortal: '2.1 Открывается портал флит-менеджера.',
  },
};
