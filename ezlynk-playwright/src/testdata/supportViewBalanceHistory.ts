import { readRunTag } from './runData.js';
const CASE_ID = 'AA-901362-001';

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
 * Строит Email техника "Test Only Tech 1": адрес ящика IMAP с меткой +aa901362[-N]-<метка прогона>.
 * Письма на такие адреса приходят в ящик IMAP (context/README); суффикс -N (с 2) — запасные адреса,
 * если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return `${local}+aa901362${suffix}-${readRunTag()}@${domain}`;
}

/**
 * Данные кейса AA-901362-001: сотрудник поддержки в разделе "Technician" результатов глобального
 * поиска видит "View balance history" и не видит "Add tokens".
 */
export const SUPPORT_VIEW_BALANCE_HISTORY = {
  caseId: CASE_ID,
  title: 'В разделе "Technician" результатов поиска доступна "View balance history"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Глобальный поиск стенда находит пользователя только по полному Email (запрос ' +
          '"Test Only Tech 1" даёт "No users found"), поэтому техник "Test Only Tech 1" готовится ' +
          'регистрацией на адресе ящика IMAP с меткой +aa901362[-N]-<метка прогона> и ищется по Email.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Таймаут теста: подготовка техника (регистрация и письмо при первом прогоне), вход и поиск. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  /** Данные страницы "Fill in to complete the registration" техника кейса. */
  technicianForm: {
    name: 'Test Only Tech 1',
    phone: '+12025551362',
  },
  routes: { search: '/wp/search', login: '/account/login' },
  texts: {
    technicianSection: /^\s*Technician\s*$/,
    name: /^\s*Name\s*$/,
    technicianName: /^\s*Test Only Tech 1\s*$/,
    viewBalanceHistory: /^\s*View balance history\s*$/,
    addTokens: /^\s*Add tokens\s*$/i,
    logOut: /^\s*Log out\s*$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    viewBalanceHistory: '1.1 В разделе доступна кнопка "View balance history".',
    noAddTokens: '1.2 Кнопки "Add tokens" в разделе нет.',
  },
};
