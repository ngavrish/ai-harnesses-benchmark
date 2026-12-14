import { readRunTag } from './runData.js';
const CASE_ID = 'AA-901363-001';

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
 * Строит Email техника "Test Only Tech 1": {{MAIL_LOCAL}}+aa901363[-N]-<метка прогона> на домене ящика IMAP.
 * Письма стенда приходят в ящик IMAP только на адреса домена MAIL_IMAP_USER с «+меткой» (подготовка).
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return `${local}+aa901363${suffix}-${readRunTag()}@${domain}`;
}

/** Имя техника из Test Data кейса. */
const TECHNICIAN_NAME = 'Test Only Tech 1';

/** Данные кейса AA-901363-001: сотрудник поддержки открывает историю баланса техника из поиска. */
export const SUPPORT_BALANCE_HISTORY = {
  caseId: CASE_ID,
  title: 'View balance history открывает историю транзакций выбранного пользователя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Аккаунта "Test Only Tech 1" на стенде нет, а поиск ищет только по email, поэтому техник ' +
          '"Test Only Tech 1" регистрируется на адресе MAIL_IMAP_USER с меткой +aa901363[-N]-<метка прогона> ' +
          'и ищется по этому адресу.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Таймаут теста: регистрация техника, письмо подтверждения и страница истории баланса. */
  testTimeoutMs: 480_000,
  /** Ожидание входа и загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  /** Данные страницы "Fill in to complete the registration" техника кейса. */
  technicianForm: { name: TECHNICIAN_NAME, phone: '+12025551363' },
  /** Ожидаемое содержимое страницы истории баланса (пункт 1.1). */
  expectedView: {
    breadcrumbs: ['Search results', `${TECHNICIAN_NAME} balance history`],
    summaryTechnician: TECHNICIAN_NAME,
    reportOfSearchedTechnician: true,
    historyShown: true,
  },
  routes: {
    /** /wp/search/<id>/balanceReport — страница истории баланса пользователя. */
    balanceReport: /^\/wp\/search\/(\d+)\/balanceReport$/,
  },
  api: {
    /** GET /api/admin/user/<id>/balance/history/transactions — транзакции пользователя. */
    transactions: /^\/api\/admin\/user\/(\d+)\/balance\/history\/transactions$/i,
  },
  texts: {
    logIn: 'Log in',
    viewBalanceHistory: 'View balance history',
    reportSummary: /^\s*report summary\s*$/i,
    technician: 'Technician',
  },
  /** Параметр адреса страницы истории с Email пользователя. */
  emailParam: 'email',
};
