import { createRunEmail } from './runData.js';
const CASE_ID = 'AA-901151-001';

/** Имя техника из Test Data кейса. */
const TECHNICIAN_NAME = 'Test Only Tech 1';

/** Число транзакций в выбранном периоде (Preconditions кейса). */
const TRANSACTIONS = 8;

/**
 * Строит Email техника "Test Only Tech 1": адрес ящика IMAP с меткой +aa901151[-N]-<метка прогона>.
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  return createRunEmail(attempt > 1 ? `aa901151-${attempt}` : 'aa901151');
}

/** Данные кейса AA-901151-001: "Download CSV" скачивает отчёт истории баланса. */
export const ADMIN_BALANCE_HISTORY_CSV = {
  caseId: CASE_ID,
  title: 'Download CSV скачивает отчёт истории баланса',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Аккаунта "Test Only Tech 1" на стенде нет, а поиск ищет только по email, поэтому техник ' +
          '"Test Only Tech 1" регистрируется на адресе MAIL_IMAP_USER с меткой +aa901151[-N]-<метка прогона>. ' +
          '8 транзакций периода создаются восемью начислениями по 1 токену через "Add tokens". ' +
          '"Папка загрузок" — скачивание браузера теста; Cleanup удаляет скачанный файл.',
      },
    ],
  },
  buildEmail,
  /** Данные страницы "Fill in to complete the registration" техника кейса. */
  technicianForm: { name: TECHNICIAN_NAME, phone: '+12025551151' },
  /** Подготовка: число начислений и токенов в каждом. */
  transactions: TRANSACTIONS,
  tokensPerTransaction: 1,
  /** Начало периода 01.01.2021 в календаре "Start" (конец — дата прогона, по умолчанию). */
  periodStart: { year: '2021', month: '1', dayLabel: '1-1-2021' },
  /** Ожидание скачивания файла. */
  downloadTimeoutMs: 60_000,
  texts: {
    downloadCsv: 'Download CSV',
    transactions: 'Transactions',
    technicianPrefix: 'Technician,',
    transactionsPrefix: 'Transactions,',
  },
  /** Ожидаемый скачанный отчёт (пункт 1.1, data-model.md DownloadedReport). */
  expectedReport: {
    extension: '.csv',
    fileNamePrefix: `balance_history_${TECHNICIAN_NAME.replace(/ /gu, '_')}_`,
    firstLine: 'Balance history report',
    technicianLine: `Technician,${TECHNICIAN_NAME}`,
    transactionsLine: `Transactions,${TRANSACTIONS}`,
  },
  steps: {
    downloaded: '1.1 В папке загрузок появляется CSV-отчёт истории баланса',
  },
};
