import { createRunEmail, createRunName } from './runData.js';
import type { PortalSwitchParty } from './portalSwitch.js';

const CASE_ID = 'AA-900037-001';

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
 * Строит адрес участника кейса на домене ящика IMAP с меткой прогона: {{MAIL_LOCAL}}+aa900037[-rN]-<метка>
 * для техника и {{MAIL_LOCAL}}+aa900037-2[-N]-<метка> для пригласившей компании. Суффикс — запасные адреса,
 * если прежний остался в непригодном состоянии.
 * @param tag — Метка участника из кейса.
 * @param retryPrefix — Префикс номера запасного адреса.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес участника.
 */
function buildAddress(tag: string, retryPrefix: string, attempt: number): string {
  return createRunEmail(attempt > 1 ? `${tag}-${retryPrefix}${attempt}` : tag);
}

/** "Name displayed" пригласившей компании с меткой прогона — фактическое название компании. */
const COMPANY_NAME = createRunName('AA-900037 company');

/** Название компании, экранированное для регулярных выражений. */
const ESCAPED_COMPANY_NAME = COMPANY_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Данные кейса AA-900037-001: "Accept invitation" в "Roles Shared with Me" подтверждает аккаунт эмплои. */
export const EMPLOYEE_INVITATION_ACCEPT = {
  caseId: CASE_ID,
  title: 'Принятие роли через "Accept invitation" подтверждает аккаунт эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник и пригласившая компания ' +
          'берутся на адресе MAIL_IMAP_USER с метками +aa900037-<метка прогона> и +aa900037-2-<метка прогона>; ' +
          '"Name displayed" обоих — с меткой прогона.',
      },
    ],
  },
  readEnv,
  /** Техник кейса "AA-900037 tech", которого приглашают эмплои. */
  user: {
    /**
     * Строит адрес техника кейса.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес техника.
     */
    buildEmail: (attempt: number): string => buildAddress('aa900037', 'r', attempt),
    technicianForm: { name: createRunName('AA-900037 tech'), phone: '+12025550137' },
    fleetForm: { firstName: 'AA900037', lastName: 'Employee', carrierName: 'AA-900037 tech' },
  } satisfies PortalSwitchParty,
  /** Пригласившая компания — техник "AA-900037 company". */
  company: {
    /**
     * Строит адрес пригласившей компании.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес компании.
     */
    buildEmail: (attempt: number): string => buildAddress('aa900037-2', '', attempt),
    technicianForm: { name: COMPANY_NAME, phone: '+12025550237' },
    fleetForm: { firstName: 'AA900037', lastName: 'company', carrierName: COMPANY_NAME },
  } satisfies PortalSwitchParty,
  /** Фактическое название пригласившей компании. */
  companyName: COMPANY_NAME,
  /** "First name", "Last name" и "Phone" из данных кейса (окно "INVITE EMPLOYEE" и страница регистрации). */
  invitee: { firstName: 'AA900037', lastName: 'Employee', phone: '+12025550137' },
  /** Таймаут теста: две регистрации с письмами подтверждения, приглашение, сценарий и Cleanup. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки портала и смены аккаунта: на стенде занимает до минуты. */
  portalLoadTimeoutMs: 180_000,
  loginCodes: { ok: 'OK' },
  /** Алиас роли аккаунта эмплои техника (operation/info roleRealm.alias). */
  employeeRole: 'technicianEmployee',
  texts: {
    /** Пункт "Roles Shared with Me" с ожидающим приглашением: "Employee at <компания>" и "Accept invitation". */
    acceptInvitation: /^\s*Accept invitation\s*$/,
    registrationHeader: /^\s*Fill in to complete the registration\s*$/i,
    /** Пункт меню 3dot строки эмплои: "Delete employee" (принятое приглашение) или "Delete invite" (ожидающее). */
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
    completed: /successfully completed the registration/i,
  },
  /** Адрес страницы "Customers" портала техника (с параметрами сортировки). */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Заголовок портала эмплои пригласившей компании: "technician | <компания> (employee)". */
  employeePortalTitle: new RegExp(
    `^\\s*technician\\s*\\|\\s*${ESCAPED_COMPANY_NAME}\\s*\\(employee\\)\\s*$`,
    'i',
  ),
  /** Текст пункта с ожидающим приглашением: "Employee at <компания>" и кнопка "Accept invitation". */
  pendingItemText: new RegExp(`^\\s*Employee at ${ESCAPED_COMPANY_NAME}\\s*Accept invitation\\s*$`),
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    acceptShown:
      '2.1 Рядом с пунктом, начинающимся с "Employee at " и заканчивающимся фактическим названием пригласившей компании, отображается кнопка "Accept invitation".',
    registrationOpened: '3.1 Открывается страница "Fill in to complete the registration".',
    emailReadOnly: '3.2 Поле "Email" содержит Email техника и недоступно для редактирования.',
    fieldsEditable: '3.3 Поля "First name", "Last name" и "Phone" доступны для редактирования.',
    employeeConfirmed: '7.1 Аккаунт эмплои становится подтверждённым.',
    companyCustomers: '7.2 Открывается страница "Customers" пригласившей компании.',
  },
};
