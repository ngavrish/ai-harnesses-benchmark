import { createRunEmail, createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901125-001';

/**
 * Данные кейса AA-901125-001: валидно заполненная форма CCPA создаёт заявку и открывает страницу подтверждения.
 * Учётные данные сотрудника поддержки (SUPPORT_EMAIL/SUPPORT_PASSWORD) читает базовая страница входа,
 * администратора (ADMIN_EMAIL/ADMIN_PASSWORD) — ADMIN_CCPA_MENU.
 */
export const CCPA_REQUEST_SUBMIT = {
  caseId: CASE_ID,
  title: 'Валидно заполненная форма CCPA создаёт заявку и открывает страницу подтверждения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Значение поля "Name": имя из кейса с меткой прогона (заявки удалить нельзя).
   * @returns Имя вида "AA-901125 name <метка прогона>".
   */
  createName(): string {
    return createRunName('AA-901125 name');
  },
  /**
   * Значение поля "Email": plus-адрес "+aa901125" общего ящика с номером повтора и меткой прогона.
   * @param repeatIndex — Номер повтора теста.
   * @returns Адрес для поля "Email".
   */
  createEmail(repeatIndex: number): string {
    return createRunEmail(`aa901125-r${repeatIndex}`);
  },
  texts: {
    ccpaLink:
      'Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information',
    submitButton: 'Submit',
  },
  /** Ожидаемая страница подтверждения (пробелы нормализованы). */
  confirmation: {
    title:
      'DO NOT SELL OR SHARE MY PERSONAL INFORMATION AND LIMIT THE USE OF SENSITIVE INFORMATION',
    message:
      'Your request has been submitted. You can now return to the application you were using.',
  },
  routes: {
    ccpaForm: '/ccpa/doNotSellMyPersonalInformation',
    adminRequests: '/wp/administration/doNotSellMyPersonalInfo?sortBy=date&sortDir=desc',
  },
  api: { ccpaSubmit: '/api/ccpa' },
  /** Строки списка заявок администратора и их обрезаемые ячейки (Name, Email; Date — отдельно). */
  locators: { adminRow: 'app-table-body-row', adminCell: '.truncated-text-inner' },
  /** Шаг прокрутки колесом для догрузки следующей порции списка. */
  scrollStepPx: 2_000,
  newTabTimeoutMs: 15_000,
  loadTimeoutMs: 60_000,
  expected: '2.2 Открывается страница подтверждения.',
  expectedCreated: '2.1 Создаётся новая заявка.',
};
