import { createRunEmail } from './runData.js';
const CASE_ID = 'AA-901148-001';

/** Сокращённые названия месяцев в поле выбора дат ("Nov 26 — Dec 03, 2026"). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Миллисекунд в сутках. */
const DAY_MS = 86_400_000;

/**
 * Строит Email техника "Test Only Tech 1": адрес ящика IMAP с меткой +aa901148[-N]-<метка прогона>.
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  return createRunEmail(attempt > 1 ? `aa901148-${attempt}` : 'aa901148');
}

/**
 * Разбирает текст поля выбора дат "MMM DD[, YYYY] — MMM DD, YYYY" и считает длительность диапазона.
 * Год начала стенд пишет только если он отличается от года конца.
 * @param text — Текст поля, например "Nov 26 — Dec 03, 2026".
 * @returns Число суток между началом и концом диапазона.
 */
function parseRangeDays(text: string): number {
  const match = /^\s*(\w{3}) (\d{1,2})(?:, (\d{4}))?\s*—\s*(\w{3}) (\d{1,2}), (\d{4})\s*$/u.exec(
    text,
  );
  if (!match) throw new Error(`Диапазон дат не распознан: "${text}"`);
  const [, fromMonth = '', fromDay = '', fromYear, toMonth = '', toDay = '', toYear = ''] = match;
  const fromMonthIndex = MONTHS.indexOf(fromMonth);
  const toMonthIndex = MONTHS.indexOf(toMonth);
  if (fromMonthIndex < 0 || toMonthIndex < 0) throw new Error(`Месяц не распознан: "${text}"`);
  const startYear =
    fromYear !== undefined
      ? Number(fromYear)
      : Number(toYear) - (fromMonthIndex > toMonthIndex ? 1 : 0);
  const from = Date.UTC(startYear, fromMonthIndex, Number(fromDay));
  const to = Date.UTC(Number(toYear), toMonthIndex, Number(toDay));
  return Math.round((to - from) / DAY_MS);
}

/** Данные кейса AA-901148-001: календарь истории баланса открывается с недельным диапазоном. */
export const ADMIN_BALANCE_HISTORY_RANGE = {
  caseId: CASE_ID,
  title: 'Календарь истории баланса открывается с недельным диапазоном по умолчанию',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Аккаунта "Test Only Tech 1" на стенде нет, а поиск ищет только по email, поэтому техник ' +
          '"Test Only Tech 1" регистрируется на адресе MAIL_IMAP_USER с меткой +aa901148[-N]-<метка прогона> ' +
          'и ищется по этому адресу. Календарь закрывается повторным нажатием поля дат.',
      },
    ],
  },
  buildEmail,
  parseRangeDays,
  /** Данные страницы "Fill in to complete the registration" техника кейса. */
  technicianForm: { name: 'Test Only Tech 1', phone: '+12025551148' },
  /** Ожидаемая длительность исходного диапазона (пункт 1.2): одна неделя. */
  weekDays: 7,
  texts: { start: 'Start', end: 'End', apply: 'Apply' },
  steps: {
    calendars: '1.1 Открываются календари "Start" и "End" с кнопкой "Apply"',
    weekRange:
      '1.2 До выбора нового интервала в выборе дат отображается диапазон длительностью одна неделя',
  },
};
