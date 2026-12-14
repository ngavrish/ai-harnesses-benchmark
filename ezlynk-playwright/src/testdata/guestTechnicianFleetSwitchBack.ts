import { GUEST_TECHNICIAN_FLEET_SWITCH } from './guestTechnicianFleetSwitch.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900066-003';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900066-3-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Аккаунты флит-менеджера и гостевого техника не удаляются, поэтому каждому прогону нужен новый логин.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900066-3-r${repeat}${suffix}`);
}

/**
 * Данные кейса AA-900066-003: гостевой техник, созданный из портала флит-менеджера через 9dot "Technician",
 * переключается обратно в портал флит-менеджера.
 */
export const GUEST_TECHNICIAN_FLEET_SWITCH_BACK = {
  caseId: CASE_ID,
  title:
    'Гостевой техник с аккаунтом флит-менеджера, открытым через Access now, переключается через 9dot в портал флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900066-3-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900016-fm@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик ' +
          'IMAP, а аккаунты не удаляются; регистрация и подтверждение — в отдельном контексте браузера, ' +
          'вход, "Access now" в FLEET MANAGER и 9dot "Technician" — в контексте теста.',
      },
    ],
  },
  buildEmail,
  readEnv: GUEST_TECHNICIAN_FLEET_SWITCH.readEnv,
  testTimeoutMs: GUEST_TECHNICIAN_FLEET_SWITCH.testTimeoutMs,
  logsUrl: GUEST_TECHNICIAN_FLEET_SWITCH.logsUrl,
  fleetManagerPortalTitle: GUEST_TECHNICIAN_FLEET_SWITCH.fleetManagerPortalTitle,
  texts: GUEST_TECHNICIAN_FLEET_SWITCH.texts,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    fleetManagerOption: '1.1 В меню доступна опция "Fleet Manager".',
    fleetManagerPortal: '2.1 Открывается портал флит-менеджера.',
  },
};
