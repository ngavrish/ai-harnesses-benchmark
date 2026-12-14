import { GUEST_TECHNICIAN_FLEET_SWITCH } from './guestTechnicianFleetSwitch.js';
import type { PortalSwitchParty } from './portalSwitch.js';
import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-900066-004';

/**
 * Строит Email флит-менеджера кейса: {{MAIL_LOCAL}}+aa900066-4-fm-r<повтор>[-N]-<метка прогона> на домене
 * ящика IMAP. Аккаунты не удаляются, поэтому каждому прогону нужен новый логин.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес флит-менеджера.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900066-4-fm-r${repeat}${suffix}`);
}

/**
 * Строит Email эмплои флит-менеджера: {{MAIL_LOCAL}}+aa900066-4-emp-r<повтор>-<метка прогона>.
 * @param repeat — Номер повтора теста.
 * @returns Адрес эмплои.
 */
function buildEmployeeEmail(repeat: number): string {
  return createRunEmail(`aa900066-4-emp-r${repeat}`);
}

/**
 * Строит Email флит-менеджера кейса для первого повтора (нужен типу участника PortalSwitchPage).
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес флит-менеджера.
 */
function buildFleetManagerEmail(attempt: number): string {
  return buildEmail(0, attempt);
}

/**
 * Строит участника "флит-менеджер кейса" для формы "PLEASE FILL IN YOUR ACCOUNT INFO";
 * перевозчик назван с меткой прогона.
 * @returns Данные участника для PortalSwitchPage.
 */
function buildFleetManagerParty(): PortalSwitchParty {
  return {
    buildEmail: buildFleetManagerEmail,
    technicianForm: { name: createRunName('AA-900066-4 fm'), phone: '+12025550164' },
    fleetForm: {
      firstName: 'AA-900066',
      lastName: 'fm',
      carrierName: createRunName('AA-900066-4 fm'),
    },
  };
}

/**
 * Данные кейса AA-900066-004: эмплои флит-менеджера в гостевом аккаунте техника переключается через 9dot
 * в портал флит-менеджера.
 */
export const GUEST_TECHNICIAN_FLEET_EMPLOYEE_SWITCH = {
  caseId: CASE_ID,
  title:
    'Эмплои флит-менеджера в гостевом аккаунте техника переключается через 9dot в портал флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Флит-менеджер и эмплои берутся на адресах MAIL_IMAP_USER с метками +aa900066-4-fm-r<повтор>[-N]-<метка прогона> ' +
          'и +aa900066-4-emp-r<повтор>-<метка прогона> вместо {{MAIL_LOCAL}}+aa900016-fm / +aa900016-fmemp@{{MAIL_DOMAIN}}: ' +
          'письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, а аккаунты не удаляются. Перед приглашением ' +
          'аккаунт флит-менеджера заполняется формой /eld/wp/fleet-manager/create.',
      },
    ],
  },
  buildEmail,
  buildEmployeeEmail,
  readEnv: GUEST_TECHNICIAN_FLEET_SWITCH.readEnv,
  /** Таймаут теста: регистрация, форма флит-менеджера, приглашение с письмом (до 5 мин), входы, переключения. */
  testTimeoutMs: 900_000,
  pageLoadTimeoutMs: GUEST_TECHNICIAN_FLEET_SWITCH.pageLoadTimeoutMs,
  /** Задержка app-button после отрисовки: более ранний клик теряется. */
  buttonClickDelayMs: 300,
  /** Раскрытие ссылки письма-приглашения (трекер sendgrid): число попыток и таймаут запроса. */
  inviteRedirect: { attempts: 3, timeoutMs: 30_000 },
  routes: GUEST_TECHNICIAN_FLEET_SWITCH.routes,
  buildFleetManagerParty,
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900066', lastName: 'employee' },
  roles: {
    fleetManagerEmployee: 'eldFleetManagerEmployee',
    guestTechnician: GUEST_TECHNICIAN_FLEET_SWITCH.roles.guestTechnician,
  },
  customersUrl: GUEST_TECHNICIAN_FLEET_SWITCH.customersUrl,
  logsUrl: GUEST_TECHNICIAN_FLEET_SWITCH.logsUrl,
  /** Заголовок портала флит-менеджера эмплои: "FLEET MANAGER | <перевозчик> (EMPLOYEE)" (регистр задаёт CSS). */
  fleetManagerPortalTitle: /^\s*fleet manager\b/iu,
  texts: {
    technician: GUEST_TECHNICIAN_FLEET_SWITCH.texts.technician,
    fleetManager: GUEST_TECHNICIAN_FLEET_SWITCH.texts.fleetManager,
    closeModal: /^\s*Close\s*$/,
    /** Окно, которое стенд показывает флит-менеджеру без подписки через несколько секунд после загрузки. */
    subscriptionNotActive: /subscription not active/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    fleetManagerOption: '1.1 В меню доступна опция "Fleet Manager".',
    fleetManagerPortal: '2.1 Открывается портал флит-менеджера.',
  },
};
