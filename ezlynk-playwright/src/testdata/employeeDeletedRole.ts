import { createRunEmail, createRunName } from './runData.js';
import type { PortalSwitchParty } from './portalSwitch.js';

const CASE_ID = 'AA-900038-001';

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
 * Строит адрес участника кейса на домене ящика IMAP с меткой прогона: {{MAIL_LOCAL}}+aa900038[-rN]-<метка>
 * для техника и {{MAIL_LOCAL}}+aa900038-owner[-rN]-<метка> для пригласившей компании. Суффикс -rN —
 * запасные адреса, если прежний остался в непригодном состоянии.
 * @param tag — Метка участника из кейса.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес участника.
 */
function buildAddress(tag: string, attempt: number): string {
  return createRunEmail(attempt > 1 ? `${tag}-r${attempt}` : tag);
}

/**
 * Экранирует текст для регулярного выражения.
 * @param text — Исходный текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** "Name displayed" пригласившей компании с меткой прогона — фактическое название компании. */
const OWNER_COMPANY = createRunName('AA-900038 owner');

/** Данные кейса AA-900038-001: переход в удалённый аккаунт эмплои показывает "Account deleted". */
export const EMPLOYEE_DELETED_ROLE = {
  caseId: CASE_ID,
  title: 'Переход в удалённый аккаунт эмплои отображает "Account deleted" и удаляет роль из списка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник и пригласившая компания ' +
          'берутся на адресе MAIL_IMAP_USER с метками +aa900038-<метка прогона> и +aa900038-owner-<метка прогона>; ' +
          '"Name displayed" обоих — с меткой прогона.',
      },
    ],
  },
  readEnv,
  /** Техник кейса "AA-900038 tech", которого приглашают эмплои. */
  user: {
    /**
     * Строит адрес техника кейса.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес техника.
     */
    buildEmail: (attempt: number): string => buildAddress('aa900038', attempt),
    technicianForm: { name: createRunName('AA-900038 tech'), phone: '+12025550138' },
    fleetForm: { firstName: 'AA900038', lastName: 'Employee', carrierName: 'AA-900038 tech' },
  } satisfies PortalSwitchParty,
  /** Пригласившая компания — техник "AA-900038 owner". */
  owner: {
    /**
     * Строит адрес пригласившей компании.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес компании.
     */
    buildEmail: (attempt: number): string => buildAddress('aa900038-owner', attempt),
    technicianForm: { name: OWNER_COMPANY, phone: '+12025550238' },
    fleetForm: { firstName: 'AA900038', lastName: 'owner', carrierName: OWNER_COMPANY },
  } satisfies PortalSwitchParty,
  /** Фактическое название пригласившей компании. */
  ownerCompany: OWNER_COMPANY,
  /** "First name", "Last name" и "Phone" эмплои (окно "INVITE EMPLOYEE" и страница принятия приглашения). */
  invitee: { firstName: 'AA900038', lastName: 'Employee', phone: '+12025550138' },
  /** Таймаут теста: две регистрации с письмами подтверждения, приглашение, принятие, удаление, сценарий. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки портала и смены аккаунта: на стенде занимает до минуты. */
  portalLoadTimeoutMs: 180_000,
  /** Задержка app-button после отрисовки: более ранний клик теряется. */
  buttonClickDelayMs: 300,
  loginCodes: { ok: 'OK' },
  roles: { technician: 'technician', technicianEmployee: 'technicianEmployee' },
  routes: { employeeConfirmation: '/wp/onboarding/employee-confirmation' },
  confirmEmployeeRequest: {
    path: '/api/web-application/operation/confirm-employee',
    method: 'POST',
  },
  texts: {
    /** Пункт меню 3dot строки эмплои: "Delete employee" у принятого приглашения ("Delete invite" — у ожидающего). */
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
    submit: /^\s*Submit\s*$/,
    accountDeleted: /^\s*Account deleted\s*$/i,
    noRolesPlaceholder:
      'If you accept a role in the future, you will be able to switch to the role here.',
  },
  /** Текст пункта роли эмплои пригласившей компании: "Employee at <компания>" (без "Accept invitation"). */
  employeeAtOwnerText: new RegExp(`Employee at\\s+${formatRegExpLiteral(OWNER_COMPANY)}`),
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    accountDeletedModal: '3.1 Отображается модальное окно "Account deleted".',
    roleAbsent: '5.1 Пункт "Employee at AA-900038 owner" отсутствует.',
    placeholder:
      '5.2 Отображается текст "If you accept a role in the future, you will be able to switch to the role here.".',
  },
};
