import { GUEST_TECHNICIAN_FLEET_SWITCH } from './guestTechnicianFleetSwitch.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900066-001';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900066-1-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Шаг 2 создаёт гостевой аккаунт флит-менеджера, который не удаляется, поэтому каждому прогону нужен
 * новый логин (кейс сам предписывает новый адрес на повторный прогон: -1-2, -1-3 …).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900066-1-r${repeat}${suffix}`);
}

/** Данные кейса AA-900066-001: гостевой техник без аккаунта флит-менеджера переключается в портал FM. */
export const GUEST_TECHNICIAN_NO_FLEET_SWITCH = {
  caseId: CASE_ID,
  title:
    'Гостевой техник без аккаунта флит-менеджера переключается через 9dot в портал флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900066-1-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900066-1@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик ' +
          'IMAP, а гостевые аккаунты не удаляются; регистрация и подтверждение — в отдельном контексте ' +
          'браузера, вход и "Access now" в TECHNICIAN — в контексте теста.',
      },
    ],
  },
  buildEmail,
  readEnv: GUEST_TECHNICIAN_FLEET_SWITCH.readEnv,
  testTimeoutMs: GUEST_TECHNICIAN_FLEET_SWITCH.testTimeoutMs,
  pageLoadTimeoutMs: GUEST_TECHNICIAN_FLEET_SWITCH.pageLoadTimeoutMs,
  routes: GUEST_TECHNICIAN_FLEET_SWITCH.routes,
  roles: {
    guestTechnician: 'technicianGuest',
    /** Аккаунты флит-менеджера любого вида: по Preconditions их у пользователя нет. */
    fleetManagerRoles: ['eldFleetManager', 'eldFleetManagerGuest', 'eldFleetManagerEmployee'],
  },
  customersUrl: GUEST_TECHNICIAN_FLEET_SWITCH.customersUrl,
  logsUrl: GUEST_TECHNICIAN_FLEET_SWITCH.logsUrl,
  fleetManagerPortalTitle: GUEST_TECHNICIAN_FLEET_SWITCH.fleetManagerPortalTitle,
  texts: GUEST_TECHNICIAN_FLEET_SWITCH.texts,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    fleetManagerOption: '1.1 В меню доступна опция "Fleet Manager".',
    fleetManagerPortal: '2.1 Открывается портал флит-менеджера.',
  },
};
