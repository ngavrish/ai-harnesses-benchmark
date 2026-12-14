const CASE_ID = 'AA-901046-001';

/** Сокращённые названия месяцев в поле с датами ("Nov 27 — Dec 04, 2026"). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Ожидаемый диапазон: подписи дней календаря ("M-D-YYYY") и текст поля с датами. */
export type ExpectedRange = { startLabel: string; endLabel: string; text: string };

/** Календарная дата браузера: год, месяц (1–12) и день. */
export type CalendarDate = { year: number; month: number; day: number };

/**
 * Формирует подпись ячейки дня календаря, как её пишет стенд: "11-27-2026".
 * @param date — Календарная дата.
 * @returns Подпись ячейки "M-D-YYYY".
 */
function formatDayLabel(date: CalendarDate): string {
  return `${date.month}-${date.day}-${date.year}`;
}

/**
 * Формирует дату поля с датами "MMM DD" с годом или без.
 * @param date — Календарная дата.
 * @param withYear — Добавить ", YYYY".
 * @returns Текст даты, например "Nov 27" или "Dec 04, 2026".
 */
function formatFieldDate(date: CalendarDate, withYear: boolean): string {
  const text = `${MONTHS[date.month - 1] ?? ''} ${String(date.day).padStart(2, '0')}`;
  return withYear ? `${text}, ${date.year}` : text;
}

/**
 * Строит ожидаемый диапазон по умолчанию: с даты на 7 дней раньше текущей по текущую дату включительно.
 * Год начала стенд пишет только если он отличается от года конца (ответ заказчика F.67: "Oct 26 — Nov 02, 2026").
 * @param start — Дата начала (сегодня − 7 дней).
 * @param end — Дата конца (сегодня).
 * @returns Подписи дней календаря и текст поля.
 */
function buildExpectedRange(start: CalendarDate, end: CalendarDate): ExpectedRange {
  return {
    startLabel: formatDayLabel(start),
    endLabel: formatDayLabel(end),
    text: `${formatFieldDate(start, start.year !== end.year)} — ${formatFieldDate(end, true)}`,
  };
}

/** Данные кейса AA-901046-001: календарь "Balance History" с диапазоном по умолчанию. */
export const BALANCE_HISTORY_RANGE = {
  caseId: CASE_ID,
  title:
    'Поле с датами на экране "Balance History" открывает календарь диапазона: по умолчанию последние 7 дней и текущий день',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Формат поля — как подтвердил заказчик (F.67): год у даты начала только если он отличается от года конца. ' +
          'Календарь закрывается повторным нажатием поля с датами.',
      },
    ],
  },
  buildExpectedRange,
  /** Сдвиг начала диапазона по умолчанию от текущей даты, в днях. */
  defaultRangeDays: 7,
  texts: { start: 'Start', end: 'End', apply: 'Apply' },
  steps: {
    calendars:
      '1.1 Открывается календарь с возможностью выбрать диапазон дат ("Start", "End", "Apply")',
    selectedDays:
      '1.1 По умолчанию выбран диапазон с даты на 7 дней раньше текущей по текущую дату включительно',
    fieldText: '1.1 В поле отображается диапазон "<MMM DD> — <MMM DD, YYYY>"',
  },
  /** Пункт 1.1 — финальная проверка сценария. */
  expected:
    '1.1 Открывается календарь с возможностью выбрать диапазон дат; по умолчанию выбран диапазон с даты на 7 дней раньше текущей по текущую дату включительно (в поле отображается "<MMM DD, YYYY> — <MMM DD, YYYY>", например "Oct 26, 2026 — Nov 02, 2026").',
};
