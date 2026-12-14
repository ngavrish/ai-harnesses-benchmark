import { readRunTag } from './runData.js';
const CASE_ID = 'AA-901117-001';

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
 * Строит адрес эмплои кейса {{MAIL_LOCAL}}+aa901117-emp-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой» на домене MAIL_IMAP_USER
 * приходят в тот же ящик (подготовка, context/README).
 * @returns Адрес эмплои кейса с меткой прогона.
 */
function buildEmployeeEmail(): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  return `${local}+aa901117-emp-${readRunTag()}@${domain}`;
}

/** Данные кейса AA-901117-001: эмплои техника A переключает вкладки "Supported Vehicles". */
export const EMPLOYEE_VEHICLE_TABS = {
  caseId: CASE_ID,
  title:
    'Эмплои переключает вкладки "Supported Vehicles" GASOLINE, OTHER и DIESEL, и каждая показывает свою таблицу',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса берётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa901117-emp-<метка прогона>.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE" техника A. */
  invitee: { firstName: 'AA-901117', lastName: 'emp' },
  /** Таймаут теста: возможное приглашение с письмом по IMAP, вход и просмотр вкладок. */
  testTimeoutMs: 600_000,
  pageLoadTimeoutMs: 60_000,
  routes: { onboarding: '/wp/onboarding' },
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10' },
  /** Алиас роли аккаунта эмплои техника. */
  employeeRole: 'technicianEmployee',
  /** Заголовок портала эмплои техника A ("TECHNICIAN | AUTOTESTER (EMPLOYEE)" после CSS). */
  employeePortalTitle: /^\s*technician\s*\|\s*autotester\s*\(employee\)\s*$/i,
  inviteMail: {
    /** Текст кнопки-ссылки письма-приглашения. */
    button: /complete\s+registration/i,
    /** Сообщение страницы приглашения после успешной регистрации эмплои. */
    completed: /successfully completed the registration/i,
  },
  /** Вкладка, открытая по умолчанию (для отчёта). */
  defaultTab: 'вкладка по умолчанию',
  /** Вкладки в порядке шагов 2–4 кейса (верхний регистр задан CSS). */
  tabs: {
    gasoline: 'GASOLINE VEHICLES',
    other: 'OTHER VEHICLES',
    diesel: 'DIESEL VEHICLES',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (4.1 — в uiExpectedResults.json). */
  expected: {
    gasolineTab: '2.1 Открывается вкладка "GASOLINE VEHICLES", под ней таблица этого типа.',
    otherTab: '3.1 Открывается вкладка "OTHER VEHICLES", под ней таблица этого типа.',
  },
};
