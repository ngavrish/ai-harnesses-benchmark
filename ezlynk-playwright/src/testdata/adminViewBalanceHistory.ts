import { createRunEmail } from './runData.js';
const CASE_ID = 'AA-901147-001';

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
 * Строит Email техника "Test Only Tech 1": адрес ящика IMAP с меткой +aa901147[-N]-<метка прогона>.
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  return createRunEmail(attempt > 1 ? `aa901147-${attempt}` : 'aa901147');
}

/** Имя техника из Test Data кейса. */
const TECHNICIAN_NAME = 'Test Only Tech 1';

/** Данные кейса AA-901147-001: администратор открывает историю баланса техника из поиска. */
export const ADMIN_VIEW_BALANCE_HISTORY = {
  caseId: CASE_ID,
  title: 'Кнопка View balance history открывает историю баланса выбранного техника',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Аккаунта "Test Only Tech 1" на стенде нет, а поиск ищет только по email, поэтому техник ' +
          '"Test Only Tech 1" регистрируется на адресе MAIL_IMAP_USER с меткой +aa901147[-N]-<метка прогона> ' +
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
  technicianForm: { name: TECHNICIAN_NAME, phone: '+12025551147' },
  /** Ожидаемое содержимое страницы истории баланса (пункт 1.1). */
  expectedView: {
    breadcrumbs: ['Search results', `${TECHNICIAN_NAME} balance history`],
    summaryTechnician: TECHNICIAN_NAME,
    reportOfSearchedTechnician: true,
    historyShown: true,
  },
  routes: { search: '/wp/search' },
  texts: { searchResults: 'Search results' },
};
