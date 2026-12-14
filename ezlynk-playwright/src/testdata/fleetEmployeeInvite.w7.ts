import type { PortalSwitchParty } from './portalSwitch.w6.js';
import { createRunEmail, createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900808-001';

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

/** "Name displayed" и название перевозчика тестового флит-менеджера с меткой прогона. */
const FLEET_OWNER_NAME = createRunName('AA-900808 fm');

/**
 * Строит адрес эмплои флит-менеджера: {{MAIL_LOCAL}}+aa900808-fmemp-r<повтор>-<метка прогона> на домене
 * ящика IMAP. Номер повтора нужен потому, что метка прогона одна на воркер, а --repeat-each повторяет тест
 * в том же воркере: каждому повтору нужен новый, ещё не приглашённый техником A эмплои.
 * @param repeat — Номер повтора теста (repeatEachIndex и retry).
 * @returns Адрес эмплои.
 */
function buildFleetEmployeeEmail(repeat: number): string {
  return createRunEmail(`aa900808-fmemp-r${repeat}`);
}

/** Данные кейса AA-900808-001: приглашение зарегистрированного эмплои флит-менеджера техником A. */
export const FLEET_EMPLOYEE_INVITE = {
  caseId: CASE_ID,
  title:
    'Приглашение на Email зарегистрированного эмплои флит-менеджера отправляет письмо о регистрации эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, а учётки флит-менеджера в окружении нет, поэтому ' +
          'тестовый флит-менеджер (+aa900808-fm-<метка прогона>, свой аккаунт флит-менеджера) и его зарегистрированный ' +
          'эмплои (+aa900808-fmemp-r<повтор>-<метка прогона>) создаются в Preconditions на адресах MAIL_IMAP_USER.',
      },
    ],
  },
  readEnv,
  buildFleetEmployeeEmail,
  /** Тестовый флит-менеджер: техник со своим аккаунтом флит-менеджера, приглашающий эмплои. */
  fleetOwner: {
    /**
     * Строит адрес тестового флит-менеджера.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес флит-менеджера.
     */
    buildEmail: (attempt: number): string =>
      createRunEmail(attempt > 1 ? `aa900808-fm-${attempt}` : 'aa900808-fm'),
    technicianForm: { name: FLEET_OWNER_NAME, phone: '+12025550808' },
    fleetForm: { firstName: 'AA-900808', lastName: 'fm', carrierName: FLEET_OWNER_NAME },
  } satisfies PortalSwitchParty,
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get technician() {
    return { email: readEnv('TECH_A_EMAIL'), baseUrl: readEnv('WEB_BASE_URL') };
  },
  /** Таймаут теста: регистрация флит-менеджера, приглашение и регистрация эмплои, сценарий с письмом, Cleanup. */
  testTimeoutMs: 1_200_000,
  /** "First name" и "Last name" из шага 2 кейса. */
  invitee: { firstName: 'AA-900808', lastName: 'fmemp' },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    invitationListed:
      '3.1 Приглашение для Email {{MAIL_LOCAL}}+aa900808-fmemp@{{MAIL_DOMAIN}} отображается в "Manage Employees".',
    registrationMail:
      '4.1 В ящик приходит письмо о регистрации эмплои для {{MAIL_LOCAL}}+aa900808-fmemp@{{MAIL_DOMAIN}}.',
  },
};
