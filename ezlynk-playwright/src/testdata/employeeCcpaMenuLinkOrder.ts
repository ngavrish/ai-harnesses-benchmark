import { createRunEmail } from './runData.js';
const CASE_ID = 'AA-901121-001';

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
 * Данные кейса AA-901121-001: у эмплои техника A ссылка CCPA в меню пользователя под "Privacy Policy".
 * Эмплои кейса создаётся в каждом прогоне: техник A приглашает его, эмплои принимает приглашение по письму.
 */
export const EMPLOYEE_CCPA_MENU_LINK_ORDER = {
  caseId: CASE_ID,
  title:
    'У эмплои ссылка "Do not Sell or Share My Personal Information…" находится в меню под "Privacy Policy"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса берётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa901121-emp-<метка прогона>.',
      },
    ],
  },
  readEnv,
  /**
   * Строит адрес эмплои кейса {{MAIL_LOCAL}}+aa901121-emp-<метка прогона> на домене ящика IMAP.
   * @returns Адрес эмплои кейса.
   */
  buildEmployeeEmail: (): string => createRunEmail('aa901121-emp'),
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE" техника A. */
  invitee: { firstName: 'AA-901121', lastName: 'emp' },
  /** Таймаут теста: приглашение с письмом по IMAP, приём приглашения, вход и меню. */
  testTimeoutMs: 600_000,
  /** Ожидание снятия загрузки портала после входа. */
  loadTimeoutMs: 60_000,
  /** Пункт 1.1 — финальная проверка сценария (текст также в uiExpectedResults.json). */
  expected:
    '1.1 Ссылка "Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information" находится под ссылкой "Privacy Policy".',
};
