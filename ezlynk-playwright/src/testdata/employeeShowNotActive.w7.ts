import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-900796-001';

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
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa900796-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а зарегистрированный логин
 * повторно по ссылке приглашения не регистрируется.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900796-emp-r${attempt}` : 'aa900796-emp');
}

/** Данные кейса AA-900796-001: чекбокс "Show not active" показывает и скрывает эмплои "Not active". */
export const EMPLOYEE_SHOW_NOT_ACTIVE = {
  caseId: CASE_ID,
  title: 'Чекбокс "Show not active" показывает и скрывает эмплои со статусом "Not active"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса создаётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900796-emp-<метка прогона>; строка эмплои находится ' +
          'поиском "Search by name, email" по своему адресу (список "Manage Employees" общий и постраничный).',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: вход, приглашение с письмом, регистрация, шаги и Cleanup. */
  testTimeoutMs: 720_000,
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  /** Сохранение статуса из списка "Status": PUT ?id=&version=&status=. */
  statusRequest: { path: '/api/companyEmployee/status', method: 'PUT' },
  /** Параметр поиска в запросе списка эмплои. */
  searchParam: 'query',
  /** Параметр чекбокса "Show not active" в запросе списка (передаётся только при установленном чекбоксе). */
  showNotActiveParam: 'showNotActive',
  /** Значения статуса в ответе списка и в списке "Status". */
  statuses: {
    active: 'Active',
    notActive: 'Not active',
    pending: 'Pending',
  },
  invitee: {
    firstName: 'AA-900796',
    lastName: 'inactive',
  },
  /** Приём приглашения эмплои по ссылке из письма. */
  inviteAcceptance: {
    /** Текст кнопки-ссылки письма-приглашения. */
    button: /complete\s+registration/i,
    /** Сообщение страницы приглашения после успешной регистрации эмплои. */
    completed: /successfully completed the registration/i,
    /** Заголовок окна Privacy Policy. */
    privacy: 'Please read and accept Privacy Policy',
    pageLoadTimeoutMs: 60_000,
    /** Задержка app-button: клик раньше 300 мс после загрузки документа теряется. */
    buttonClickDelayMs: 300,
  },
  texts: {
    notActiveStatus: /^\s*Not active\s*$/,
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    notActiveShown: '1.1 В списке появляются эмплои со статусом "Not active".',
    notActiveHidden: '2.1 Эмплои со статусом "Not active" исчезают из списка.',
  },
};
