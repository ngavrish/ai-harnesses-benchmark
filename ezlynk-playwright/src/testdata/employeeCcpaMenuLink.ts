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
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa901121-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а каждый повтор создаёт своего эмплои.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa901121-emp-r${attempt}` : 'aa901121-emp');
}

/** Данные кейса AA-901121-001: у эмплои ссылка CCPA в меню пользователя под "Privacy Policy". */
export const EMPLOYEE_CCPA_MENU_LINK = {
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
          'Эмплои кейса создаётся на адресе MAIL_IMAP_USER с меткой +aa901121-emp-<метка прогона> ' +
          '(письма стенда на MAIL_DOMAIN не доходят до ящика IMAP): техник A приглашает его через ' +
          '"INVITE EMPLOYEE", эмплои завершает регистрацию по ссылке из письма с паролем TEST_PASSWORD, ' +
          'входит и открывает портал "Technician" (аккаунт эмплои). Cleanup дополнительно удаляет эмплои.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-901121', lastName: 'emp' },
  /** Таймаут теста: приглашение с письмом, регистрация, вход, шаг и Cleanup. */
  testTimeoutMs: 600_000,
  texts: {
    privacyPolicy: 'Privacy Policy',
    ccpa: 'Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (1.1 — в uiExpectedResults.json). */
  expected: {
    ccpaBelowPrivacyPolicy:
      '1.1 Ссылка "Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information" находится под ссылкой "Privacy Policy".',
  },
};
