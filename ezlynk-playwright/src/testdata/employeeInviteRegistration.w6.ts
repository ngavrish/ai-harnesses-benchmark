import { createRunEmail, createRunName } from './runData.w5.js';
import type { PortalSwitchParty } from './portalSwitch.w6.js';

const CASE_ID = 'AA-900816-001';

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
 * Строит Email нового эмплои кейса: {{MAIL_LOCAL}}+aa900816-new[-rN]-<метка прогона> на домене ящика IMAP.
 * Новый эмплои регистрируется в каждом повторе, поэтому адрес у повтора свой.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес нового эмплои.
 */
function buildNewEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900816-new-r${attempt}` : 'aa900816-new');
}

/**
 * Строит Email существующего пользователя кейса: {{MAIL_LOCAL}}+aa900816-tech[-N]-<метка прогона>.
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес существующего пользователя.
 */
function buildTechnicianEmail(attempt: number): string {
  return createRunEmail(attempt > 1 ? `aa900816-tech-${attempt}` : 'aa900816-tech');
}

/** Данные кейса AA-900816-001: регистрация эмплои по письму и приглашение в "Roles Shared with Me". */
export const EMPLOYEE_INVITE_REGISTRATION = {
  caseId: CASE_ID,
  title:
    'Новый эмплои регистрируется по ссылке из письма, существующий пользователь открывает приглашение в меню аккаунтов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому новый эмплои и существующий пользователь ' +
          'кейса берутся на адресе MAIL_IMAP_USER с метками +aa900816-new-<метка прогона> и ' +
          '+aa900816-tech-<метка прогона>; "Name displayed" пользователя — с меткой прогона.',
      },
    ],
  },
  readEnv,
  buildNewEmployeeEmail,
  /** Существующий пользователь AA "AA-900816 tech" (логин, подтверждение, форма техника). */
  technician: {
    buildEmail: buildTechnicianEmail,
    technicianForm: { name: createRunName('AA-900816 tech'), phone: '+12025550816' },
    fleetForm: { firstName: 'AA-900816', lastName: 'tech', carrierName: 'AA-900816 tech' },
  } satisfies PortalSwitchParty,
  /** "First name" и "Last name" окна "INVITE EMPLOYEE" для обоих приглашений. */
  invitees: {
    newEmployee: { firstName: 'AA-900816', lastName: 'new' },
    existingUser: { firstName: 'AA-900816', lastName: 'existing' },
  },
  /** Таймаут теста: регистрация пользователя, два приглашения с письмом, шаги и Cleanup. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки страниц и портала: под нагрузкой стенд отвечает дольше минуты. */
  portalLoadTimeoutMs: 180_000,
  loginCodes: { ok: 'OK' },
  statuses: { active: 'Active' },
  texts: {
    /** Пункт меню 3dot строки эмплои: "Delete employee" (принятое приглашение) или "Delete invite". */
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
    /** Письмо-приглашение: кнопка "Complete registration". */
    inviteButton: /complete\s+registration/i,
    acceptInvitation: /^\s*Accept invitation\s*$/,
    /** Пункт "Roles Shared with Me" приглашения техника A ("Employee at autotester"). */
    employeeAtOwner: /Employee at\s+autotester/i,
    registrationHeader: /^\s*Fill in to complete the registration\s*$/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    registered: '2.1 Регистрация нового эмплои завершена.',
    employeeForm: '4.1 Открывается страница заполнения данных об аккаунте эмплои.',
  },
};
