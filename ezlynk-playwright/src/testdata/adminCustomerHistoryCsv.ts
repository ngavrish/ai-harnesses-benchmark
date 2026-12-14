const CASE_ID = 'AA-901249-001';

/** Признаки скачанного отчёта (data-model.md DownloadedReport). */
export type DownloadedReport = {
  extension: string;
  fileNamePrefix: string;
  firstLine: string;
  hasTransactionsHeader: boolean;
};

/** Данные кейса AA-901249-001: "Download CSV" скачивает отчёт истории баланса кастомера. */
export const ADMIN_CUSTOMER_HISTORY_CSV = {
  caseId: CASE_ID,
  title: 'Кнопка Download CSV скачивает отчёт истории баланса кастомера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-note',
        description:
          'Страница отчёта кастомера {{TECH_B_EMAIL}} на стенде называется "AAT-CUST2 Customer balance ' +
          'history"; кастомер только читается, поэтому тест не помечен @serial. Папку загрузок заменяют ' +
          'скачивания браузера теста.',
      },
    ],
  },
  /** Таймаут теста: вход, поиск кастомера, отчёт, скачивание и Cleanup. */
  testTimeoutMs: 180_000,
  /** Ожидание события скачивания после нажатия "Download CSV". */
  downloadTimeoutMs: 60_000,
  texts: {
    downloadCsv: 'Download CSV',
    reportSummary: /^\s*report summary\s*$/i,
    transactionsHeader: 'Transaction type,Transaction details,Date/Time,Balance change',
  },
  /** Ожидаемые признаки CSV-отчёта (data-model.md DownloadedReport). */
  expectedReport: {
    extension: '.csv',
    fileNamePrefix: 'balance_history_',
    firstLine: 'Balance history report',
    hasTransactionsHeader: true,
  } satisfies DownloadedReport,
  steps: {
    downloaded: '1.1 Скачивается CSV-файл отчёта',
  },
};
