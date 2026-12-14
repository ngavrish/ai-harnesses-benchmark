import { readRunTag } from './runData.w5.js';
const CASE_ID = 'AA-901115-001';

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
 * Строит адрес эмплои кейса {{MAIL_LOCAL}}+aa901115-emp-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой» на домене MAIL_IMAP_USER
 * приходят в тот же ящик (подготовка, context/README).
 * @returns Адрес эмплои кейса с меткой прогона.
 */
function buildEmployeeEmail(): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  return `${local}+aa901115-emp-${readRunTag()}@${domain}`;
}

/** Данные кейса AA-901115-001: страница "Supported Vehicles" эмплои техника A. */
export const EMPLOYEE_SUPPORTED_VEHICLES = {
  caseId: CASE_ID,
  title:
    'Страница "Supported Vehicles" эмплои показывает список машин с моделью, Cal ID, токенами и вкладками по типам',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса берётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa901115-emp-<метка прогона>.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE" техника A. */
  invitee: { firstName: 'AA-901115', lastName: 'emp' },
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
  columns: {
    model: 'Model',
    calId: 'Cal ID',
    tokens: 'Tokens For 1 Lynk',
    /** Столбцы группы "Tokens For 1 Lynk": видимый заголовок и подзаголовок (верхний регистр — CSS). */
    tokenPlans: [
      { title: 'Receive Only', subtitle: 'PERMANENT LYNK' },
      { title: 'Send & Receive', subtitle: '4-WEEK LYNK' },
      { title: 'Send & Receive', subtitle: 'PERMANENT LYNK' },
    ],
  },
  /** Вкладки шага 2 (верхний регистр задан CSS). */
  tabs: ['DIESEL VEHICLES', 'GASOLINE VEHICLES', 'OTHER VEHICLES'],
  /** Пункты Expected results; номер пункта входит в название шага проверки (2.1 — в uiExpectedResults.json). */
  expected: {
    vehicleList: '1.1 Отображается список поддерживаемых машин.',
    modelColumn: '1.2 В таблице есть столбец "Model".',
    calIdColumn: '1.3 В таблице есть столбец "Cal ID".',
    tokenColumns:
      '1.4 Есть группа столбцов "Tokens For 1 Lynk": "Receive Only" (PERMANENT LYNK), "Send & Receive" (4-WEEK LYNK), "Send & Receive" (PERMANENT LYNK).',
  },
};
