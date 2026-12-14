import { createRunEmail, createRunName, readRunTag } from './runData.js';

const CASE_ID = 'AA-900798-001';

/** Число эмплои кейса. */
const EMPLOYEE_COUNT = 20;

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

/** Эмплои кейса: номер, адрес и имя из приглашения. */
export type ScrollInvitee = {
  number: number;
  email: string;
  firstName: string;
  lastName: string;
};

/**
 * Строит 20 эмплои кейса для повтора теста. Метка прогона одна на воркер, поэтому в адрес и фамилию
 * входит номер повтора. Адреса — {{MAIL_LOCAL}}+aa900798-N на домене ящика IMAP
 * (письма на MAIL_DOMAIN до IMAP не доходят), фамилия — номер 1–20 с меткой прогона.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100).
 * @returns Эмплои 1–20.
 */
function buildInvitees(attempt: number): ScrollInvitee[] {
  return Array.from({ length: EMPLOYEE_COUNT }, (_, index) => {
    const number = index + 1;
    return {
      number,
      email: createRunEmail(`aa900798-${number}-r${attempt}`),
      firstName: 'AA-900798',
      lastName: createRunName(`${number} r${attempt}`),
    };
  });
}

/**
 * Строит запрос поиска "Search by name, email", который находит только эмплои кейса этого повтора:
 * хвост фамилии "r<повтор> <метка прогона>".
 * @param attempt — Номер повтора теста.
 * @returns Текст поиска.
 */
function buildSearchQuery(attempt: number): string {
  return `r${attempt} ${readRunTag()}`;
}

/** Данные кейса AA-900798-001: список эмплои прокручивается. */
export const EMPLOYEE_LIST_SCROLL = {
  caseId: CASE_ID,
  title:
    'Список эмплои в "Manage Employees" прокручивается и показывает эмплои ниже видимой области',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Эмплои кейса создаются с меткой прогона: адреса MAIL_IMAP_USER +aa900798-N-r<повтор>-<метка>, ' +
          'фамилии "N r<повтор> <метка>"; список "Manage Employees" техника A общий и постраничный, ' +
          'поэтому он фильтруется поиском "Search by name, email" по своей метке.',
      },
    ],
  },
  readEnv,
  buildInvitees,
  buildSearchQuery,
  employeeCount: EMPLOYEE_COUNT,
  /** Размер окна браузера из Preconditions. */
  viewport: { width: 1366, height: 768 },
  /** Таймаут теста: 20 приглашений, шаг, 20 удалений и очистка ящика. */
  testTimeoutMs: 2_400_000,
  pageLoadTimeoutMs: 60_000,
  /** POST приглашения иногда отвечает дольше 30 с (клиент показывает "REQUEST NOT COMPLETED"). */
  inviteResponseTimeoutMs: 120_000,
  /** Шаг прокрутки колесом мыши и предел числа прокруток. */
  wheelStepPx: 400,
  maxWheelSteps: 30,
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  inviteRequest: { path: '/api/company-employee/operation/invite', method: 'POST' },
  params: { query: 'query' },
  texts: {
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
    modalOk: /^\s*OK\s*$/,
    modalCancel: /^\s*Cancel\s*$/,
  },
};
