import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900824-001';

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
 * Строит адрес эмплои кейса {{MAIL_LOCAL}}+aa900824-emp-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой» на домене MAIL_IMAP_USER
 * приходят в тот же ящик (подготовка, context/README).
 * @returns Адрес эмплои кейса с меткой прогона.
 */
function buildEmployeeEmail(): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  return `${local}+aa900824-emp-${readRunTag()}@${domain}`;
}

/** Значения полей окна "USER INFORMATION". */
export type UserInformationValues = { firstName: string; lastName: string; phone: string };

/** Данные кейса AA-900824-001: эмплои техника A сохраняет "USER INFORMATION". */
export const EMPLOYEE_USER_INFORMATION = {
  caseId: CASE_ID,
  title:
    'После заполнения формы "USER INFORMATION" валидными значениями эмплои работает в AA с ограниченным набором функций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса берётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900824-emp-<метка прогона>.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE" техника A. */
  invitee: { firstName: 'AA-900824', lastName: 'emp' },
  /** Значения шага 1 ("Phone" на стенде — поле "Contact phone" с кодом страны +1). */
  formValues: { firstName: 'AA900824', lastName: 'Employee', phone: '+12025550124' },
  /** Таймаут теста: возможное приглашение с письмом по IMAP, вход, сохранение и Cleanup. */
  testTimeoutMs: 600_000,
  pageLoadTimeoutMs: 60_000,
  /** Сохранение окна "USER INFORMATION". */
  saveRequest: { path: '/api/companyEmployee/me', method: 'PUT' },
  /** Роль текущей сессии. */
  infoRequest: { path: '/api/web-application/operation/info' },
  texts: {
    settingsMenu: 'Settings',
    userInformation: 'User Information',
    save: 'Save',
  },
  /** Алиас роли аккаунта эмплои техника. */
  employeeRole: 'technicianEmployee',
  /** Заголовок портала эмплои техника A ("TECHNICIAN | AUTOTESTER (EMPLOYEE)" после CSS). */
  employeePortalTitle: /^\s*technician\s*\|\s*autotester\s*\(employee\)\s*$/i,
  /** Пункты бокового меню техника A, которых нет у эмплои (Tech-to-Tech ECU Profile Sharing = "Sharing To Techs"). */
  technicianOnlyMenu: [
    'Configurations',
    'Sharing To Techs',
    'Technician App Information',
    'Manage Employees',
  ],
  /** Пункты "Settings" эмплои. */
  employeeSettingsMenu: ['Company Information', 'User Information'],
  /** Пункт Expected results (номер входит в название шага проверки; текст — в uiExpectedResults.json). */
  expected: {
    portal:
      '2.1 Открывается портал AA в аккаунте эмплои; доступен ограниченный набор функций (см. AA-900830 и AA-900831).',
  },
};
