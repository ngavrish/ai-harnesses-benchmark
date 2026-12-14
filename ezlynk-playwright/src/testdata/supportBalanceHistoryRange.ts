import { SUPPORT_BALANCE_HISTORY } from './supportBalanceHistory.js';
import { readRunTag } from './runData.js';

const CASE_ID = 'AA-901364-001';

/** Календарный день в часовом поясе браузера. */
export type CalendarDate = { year: number; month: number; day: number };

/** Интервал дат истории баланса. */
export type DateRange = { start: CalendarDate; end: CalendarDate };

/** Короткие названия месяцев, как их показывает стенд ("Jan 01, 2021"). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Строит Email техника "Test Only Tech 1" кейса: {{MAIL_LOCAL}}+aa901364[-N]-<метка прогона> на домене ящика IMAP.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const [local, domain] = SUPPORT_BALANCE_HISTORY.readEnv('MAIL_IMAP_USER').split('@');
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return `${local}+aa901364${suffix}-${readRunTag()}@${domain}`;
}

/**
 * Форматирует день так, как его показывает стенд: "Jan 01, 2021".
 * @param date — Календарный день.
 * @returns Текст даты.
 */
function formatDate(date: CalendarDate): string {
  return `${MONTHS[date.month - 1]} ${String(date.day).padStart(2, '0')}, ${date.year}`;
}

/**
 * Форматирует интервал с годами у обеих дат, как в "Date range" сводки: "Jan 01, 2021 — Dec 09, 2026".
 * @param range — Интервал дат.
 * @returns Текст интервала.
 */
function formatRange(range: DateRange): string {
  return `${formatDate(range.start)} — ${formatDate(range.end)}`;
}

/** Данные кейса AA-901364-001: новый интервал дат истории баланса сохраняется после "Apply". */
export const SUPPORT_BALANCE_HISTORY_RANGE = {
  caseId: CASE_ID,
  title: 'Новый интервал дат в истории баланса сохраняется после нажатия "Apply"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Аккаунта "Test Only Tech 1" на стенде нет, а поиск ищет только по email, поэтому техник ' +
          '"Test Only Tech 1" регистрируется на адресе MAIL_IMAP_USER с меткой +aa901364[-N]-<метка прогона> ' +
          'и ищется по этому адресу.',
      },
    ],
  },
  buildEmail,
  formatRange,
  readEnv: SUPPORT_BALANCE_HISTORY.readEnv,
  testTimeoutMs: SUPPORT_BALANCE_HISTORY.testTimeoutMs,
  /** Начало нового интервала из Test Data: 01.01.2021. */
  newStart: { year: 2021, month: 1, day: 1 } satisfies CalendarDate,
  /** Параметры адреса страницы истории с границами интервала (UTC ISO). */
  rangeParams: { from: 'from', to: 'to' },
  /** Ожидаемый состав открытого выбора дат (пункт 1.1). */
  expectedPicker: { titles: ['Start', 'End'], applyVisible: true },
  texts: {
    start: 'Start',
    end: 'End',
    apply: 'Apply',
    dateRange: 'Date range',
    reportSummary: SUPPORT_BALANCE_HISTORY.texts.reportSummary,
  },
  api: SUPPORT_BALANCE_HISTORY.api,
};
