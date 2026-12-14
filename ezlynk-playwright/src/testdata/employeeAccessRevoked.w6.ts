import { createRunEmail, createRunName } from './runData.js';
import type { PortalSwitchParty } from './portalSwitch.js';

const CASE_ID = 'AA-900039-001';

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
 * Строит адрес участника кейса на домене ящика IMAP с меткой прогона: {{MAIL_LOCAL}}+aa900039[-rN]-<метка>
 * для техника и {{MAIL_LOCAL}}+aa900039-owner[-rN]-<метка> для пригласившей компании. Суффикс — запасные
 * адреса, если прежний остался в непригодном состоянии.
 * @param tag — Метка участника из кейса.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес участника.
 */
function buildAddress(tag: string, attempt: number): string {
  return createRunEmail(attempt > 1 ? `${tag}-r${attempt}` : tag);
}

/**
 * Экранирует спецсимволы текста для регулярного выражения.
 * @param text — Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** "Name displayed" пригласившей компании с меткой прогона — фактическое название компании. */
const OWNER_NAME = createRunName('AA-900039 owner');

/** Данные кейса AA-900039-001: выбор деактивированной роли эмплои показывает "Access revoked". */
export const EMPLOYEE_ACCESS_REVOKED = {
  caseId: CASE_ID,
  title:
    'Переход в деактивированный аккаунт эмплои отображает "Access revoked" и удаляет роль из списка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник и пригласившая компания ' +
          'берутся на адресе MAIL_IMAP_USER с метками +aa900039-<метка прогона> и +aa900039-owner-<метка прогона>; ' +
          '"Name displayed" обоих — с меткой прогона.',
      },
    ],
  },
  readEnv,
  /** Тестовый техник "AA-900039 tech", которого приглашают эмплои. */
  user: {
    /**
     * Строит адрес тестового техника.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес техника.
     */
    buildEmail: (attempt: number): string => buildAddress('aa900039', attempt),
    technicianForm: { name: createRunName('AA-900039 tech'), phone: '+12025550139' },
    fleetForm: { firstName: 'AA900039', lastName: 'Employee', carrierName: 'AA-900039 tech' },
  } satisfies PortalSwitchParty,
  /** Пригласившая компания — техник "AA-900039 owner". */
  owner: {
    /**
     * Строит адрес пригласившей компании.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес компании.
     */
    buildEmail: (attempt: number): string => buildAddress('aa900039-owner', attempt),
    technicianForm: { name: OWNER_NAME, phone: '+12025550239' },
    fleetForm: { firstName: 'AA900039', lastName: 'owner', carrierName: OWNER_NAME },
  } satisfies PortalSwitchParty,
  /** Фактическое название пригласившей компании. */
  ownerName: OWNER_NAME,
  /** Имя, фамилия (окно "INVITE EMPLOYEE" и страница регистрации эмплои) и Phone эмплои. */
  invitee: { firstName: 'AA900039', lastName: 'Employee', phone: '+12025550139' },
  /** Таймаут теста: две регистрации с письмами подтверждения, приглашение, принятие, сценарий и Cleanup. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки портала и смены аккаунта: на стенде занимает до минуты. */
  portalLoadTimeoutMs: 180_000,
  /** app-button теряет клик раньше 300 мс после отрисовки. */
  buttonClickDelayMs: 300,
  loginCodes: { ok: 'OK' },
  /** Попытки входа в подготовке: стенд под нагрузкой иногда сбрасывает сессию сразу после входа. */
  loginAttempts: 2,
  roles: { technician: 'technician', technicianEmployee: 'technicianEmployee' },
  /** Сохранение статуса эмплои на странице "Manage Employees". */
  statusRequest: { path: '/api/companyEmployee/status', method: 'PUT' },
  /** Список эмплои на странице "Manage Employees". */
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  texts: {
    notActive: 'Not active',
    acceptInvitation: /^\s*Accept invitation\s*$/,
    registrationHeader: /^\s*Fill in to complete the registration\s*$/i,
    /** Пункт меню 3dot строки эмплои: "Delete employee" (принятое приглашение) или "Delete invite". */
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
    completed: /successfully completed the registration/i,
    accessRevoked: /^\s*Access revoked\s*$/i,
    noRolesPlaceholder:
      /^\s*If you accept a role in the future, you will be able to switch to the role here\.\s*$/,
  },
  /** Пункт "Roles Shared with Me" роли эмплои: "Employee at <фактическое название компании>". */
  employeeItemText: new RegExp(`^\\s*Employee at ${formatRegExpLiteral(OWNER_NAME)}\\s*$`),
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    accessRevoked: '3.1 Отображается модальное окно "Access revoked".',
    roleAbsent: '5.1 Пункт "Employee at AA-900039 owner" отсутствует.',
    placeholder:
      '5.2 Отображается текст "If you accept a role in the future, you will be able to switch to the role here.".',
  },
};
