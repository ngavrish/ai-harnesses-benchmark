import type { CalendarDate } from './balanceHistoryRange.js';

const CASE_ID = 'AA-901047-001';

/** Сокращённые названия месяцев в "REPORT SUMMARY" ("Jan 01, 2021"). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Сводка панели "REPORT SUMMARY" (data-model.md ReportSummary без диапазона). */
export type ReportSummaryData = {
  transactions: string;
  balanceStart: string;
  tokensUsed: string;
  tokensRefilled: string;
  balanceEnd: string;
};

/** Ответ стенда GET /api/balance/history/context (data-model.md HistoryContext). */
export type HistoryContext = { start: number; end: number; used: number; refilled: number };

/**
 * Формирует подпись ячейки дня календаря, как её пишет стенд: "1-1-2021".
 * @param date — Календарная дата.
 * @returns Подпись ячейки "M-D-YYYY".
 */
function formatCellLabel(date: CalendarDate): string {
  return `${date.month}-${date.day}-${date.year}`;
}

/**
 * Формирует дату "REPORT SUMMARY": "Jan 01, 2021".
 * @param date — Календарная дата.
 * @returns Текст даты.
 */
function formatSummaryDate(date: CalendarDate): string {
  return `${MONTHS[date.month - 1] ?? ''} ${String(date.day).padStart(2, '0')}, ${date.year}`;
}

/**
 * Формирует диапазон "REPORT SUMMARY": "Jan 01, 2021 — Dec 04, 2026" (годы у обеих дат).
 * @param start — Начало диапазона.
 * @param end — Конец диапазона.
 * @returns Текст диапазона.
 */
function formatSummaryRange(start: CalendarDate, end: CalendarDate): string {
  return `${formatSummaryDate(start)} — ${formatSummaryDate(end)}`;
}

/**
 * Строит ожидаемые данные "REPORT SUMMARY" из ответов стенда за выбранный интервал.
 * Пополнение стенд пишет со знаком "+" ("+5427"), расход — со своим знаком ("-5317").
 * @param context — Ответ GET /api/balance/history/context.
 * @param countTotal — Число транзакций из GET /api/balance/history/transactions.
 * @returns Ожидаемые значения панели.
 */
function buildExpectedSummary(context: HistoryContext, countTotal: number): ReportSummaryData {
  return {
    transactions: `${countTotal} transactions`,
    balanceStart: String(context.start),
    tokensUsed: String(context.used),
    tokensRefilled: context.refilled > 0 ? `+${context.refilled}` : String(context.refilled),
    balanceEnd: String(context.end),
  };
}

/** Данные кейса AA-901047-001: новый диапазон дат в "REPORT SUMMARY" экрана "Balance History". */
export const BALANCE_HISTORY_NEW_RANGE = {
  caseId: CASE_ID,
  title:
    'Новый диапазон дат 01.01.2021 – дата прогона отображается в "REPORT SUMMARY" вместе с данными за этот интервал',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-note',
        description:
          'Диапазон дат — параметр страницы своей сессии; Cleanup возвращает недельный диапазон, ' +
          'общие данные не меняются, поэтому тест не помечен @serial.',
      },
    ],
  },
  formatCellLabel,
  formatSummaryRange,
  buildExpectedSummary,
  /** Начало нового диапазона из Test Data: 01.01.2021 (конец — дата прогона). */
  newStart: { year: 2021, month: 1, day: 1 } satisfies CalendarDate,
  /** Сдвиг начала недельного диапазона по умолчанию (Cleanup), в днях. */
  defaultRangeDays: 7,
  api: {
    /** GET /api/balance/history/context — баланс на начало/конец, расход и пополнение за интервал. */
    context: /\/api\/balance\/history\/context$/i,
    /** GET /api/balance/history/transactions — транзакции за интервал (countTotal). */
    transactions: /\/api\/balance\/history\/transactions$/i,
  },
  texts: {
    reportSummary: /^\s*report summary\s*$/i,
    balanceStart: 'Balance at start date',
    tokensUsed: 'Tokens used',
    tokensRefilled: 'Tokens refilled',
    balanceEnd: 'Balance at end date',
  },
  steps: {
    summaryRange:
      '2.1 Выбранный диапазон 01.01.2021 – дата прогона отображается в правой боковой панели "REPORT SUMMARY"',
    summaryTransactions: '2.1 "REPORT SUMMARY" показывает число транзакций за выбранный интервал',
  },
  /** Пункт 2.1 — финальная проверка сценария (данные за интервал). */
  expected:
    '2.1 Выбранный диапазон 01.01.2021 – дата прогона отображается в правой боковой панели "REPORT SUMMARY" вместе с данными за этот интервал.',
};
