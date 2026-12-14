import { createRunEmail } from './runData.js';
import { EMPLOYEE_CCPA_MENU_LINK } from './employeeCcpaMenuLink.js';

const CASE_ID = 'AA-901124-001';

/**
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa901124-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а каждый повтор создаёт своего эмплои.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa901124-emp-r${attempt}` : 'aa901124-emp');
}

/** Данные кейса AA-901124-001: эмплои по ссылке CCPA попадает в новой вкладке на /ccpa/doNotSellMyPersonalInformation. */
export const EMPLOYEE_CCPA_LINK_OPENS = {
  caseId: CASE_ID,
  title:
    'Эмплои техника по ссылке "Do not Sell or Share My Personal Information…" попадает на /ccpa/doNotSellMyPersonalInformation',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Эмплои кейса создаётся на адресе MAIL_IMAP_USER с меткой +aa901124-emp-<метка прогона> ' +
          '(письма стенда на MAIL_DOMAIN не доходят до ящика IMAP): техник A приглашает его через ' +
          '"INVITE EMPLOYEE", эмплои завершает регистрацию по ссылке из письма с паролем TEST_PASSWORD, ' +
          'входит и открывает портал "Technician" (аккаунт эмплои). Cleanup: у новой вкладки нет истории ' +
          'для кнопки "Назад" — вкладка CCPA закрывается, исходная остаётся на стартовой странице; ' +
          'дополнительно удаляется эмплои.',
      },
    ],
  },
  readEnv: EMPLOYEE_CCPA_MENU_LINK.readEnv,
  buildEmployeeEmail,
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-901124', lastName: 'emp' },
  /** Таймаут теста: приглашение с письмом, регистрация, вход, шаги и Cleanup. */
  testTimeoutMs: 600_000,
  /** Ожидание новой вкладки после нажатия на ссылку. */
  newTabTimeoutMs: 30_000,
  /** Путь страницы CCPA из Expected results 2.1 (маршруты стенда чувствительны к регистру). */
  ccpaPath: '/ccpa/doNotSellMyPersonalInformation',
  /** Пункты Expected results; номер пункта входит в название шага проверки (2.1 — в uiExpectedResults.json). */
  expected: {
    ccpaPageInNewTab:
      '2.1 В новой вкладке браузера открывается страница /ccpa/doNotSellMyPersonalInformation.',
  },
};
