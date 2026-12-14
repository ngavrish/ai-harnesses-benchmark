const CASE_ID = 'AA-901248-001';

/** Сокращённые названия месяцев в выборе дат и в "REPORT SUMMARY" ("Jan 01, 2021"). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Календарная дата выбора дат (data-model.md CalendarDate): месяц 1–12. */
export type CalendarDate = { year: number; month: number; day: number };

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
 * Разбирает дату из параметра адреса страницы отчёта ("2026-11-27T00:00:00Z").
 * @param value — Значение параметра startDate или endDate.
 * @returns Календарная дата.
 */
function parseQueryDate(value: string): CalendarDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value);
  if (!match) throw new Error(`Дата в адресе не распознана: "${value}"`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/**
 * Строит подпись дня календаря (aria-label ячейки) вида "M-D-YYYY".
 * @param date — Календарная дата.
 * @returns Подпись ячейки дня.
 */
function formatCellLabel(date: CalendarDate): string {
  return `${date.month}-${date.day}-${date.year}`;
}

/**
 * Строит текст даты, как её показывает стенд: "Jan 01, 2021".
 * @param date — Календарная дата.
 * @returns Текст даты.
 */
function formatDisplayDate(date: CalendarDate): string {
  return `${MONTHS[date.month - 1]} ${String(date.day).padStart(2, '0')}, ${date.year}`;
}

/**
 * Строит текст интервала "Jan 01, 2021 — Dec 04, 2026". Годы начала и конца разные, поэтому выбор дат
 * и "Date range" в "REPORT SUMMARY" показывают интервал одинаково.
 * @param start — Начало интервала.
 * @param end — Конец интервала.
 * @returns Текст интервала.
 */
function formatRange(start: CalendarDate, end: CalendarDate): string {
  return `${formatDisplayDate(start)} — ${formatDisplayDate(end)}`;
}

/** Данные кейса AA-901248-001: новый интервал дат отчёта кастомера сохраняется после "Apply". */
export const ADMIN_CUSTOMER_HISTORY_RANGE = {
  caseId: CASE_ID,
  title: 'Новый интервал дат в отчёте сохраняется после нажатия Apply',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-note',
        description:
          'Страница отчёта кастомера {{TECH_B_EMAIL}} на стенде называется "AAT-CUST2 Customer balance ' +
          'history" (кастомер с этим Email — "AAT-CUST2 Customer"); кастомер только читается, интервал дат — ' +
          'параметр страницы своей сессии, поэтому тест не помечен @serial.',
      },
    ],
  },
  readEnv,
  parseQueryDate,
  formatCellLabel,
  formatRange,
  /** Таймаут теста: вход, поиск кастомера, отчёт, выбор интервала и Cleanup. */
  testTimeoutMs: 180_000,
  /** Начало нового интервала из Test Data: 01.01.2021 (конец — дата прогона). */
  newStart: { year: 2021, month: 1, day: 1 } satisfies CalendarDate,
  /** Имя кастомера {{TECH_B_EMAIL}} в "Users Credit Balance". */
  customerName: 'AAT-CUST2 Customer',
  api: {
    /** GET /api/admin/InAppPurchase/GenerateReport — данные отчёта за выбранный интервал. */
    report: /\/api\/admin\/InAppPurchase\/GenerateReport$/i,
  },
  texts: {
    balanceHistoryReport: 'Balance history report',
    start: 'Start',
    end: 'End',
    apply: 'Apply',
    reportSummary: /^\s*report summary\s*$/i,
    dateRange: 'Date range',
  },
  steps: {
    calendars: '1.1 Открываются календари "Start" и "End" с кнопкой "Apply"',
    pickerRange: '3.1 Новый интервал отображается в выборе дат',
    summaryRange: '3.1 Новый интервал отображается в "REPORT SUMMARY" ("Date range")',
  },
};
