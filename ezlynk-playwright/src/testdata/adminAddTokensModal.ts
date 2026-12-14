import { createRunEmail } from './runData.js';
const CASE_ID = 'AA-901152-001';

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
 * Строит Email техника "Test Only Tech 1": адрес ящика IMAP с меткой +aa901152[-N]-<метка прогона>.
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  return createRunEmail(attempt > 1 ? `aa901152-${attempt}` : 'aa901152');
}

/** Имя техника из Test Data кейса. */
const TECHNICIAN_NAME = 'Test Only Tech 1';

/** Данные кейса AA-901152-001: "Add tokens" открывает окно добавления токенов. */
export const ADMIN_ADD_TOKENS_MODAL = {
  caseId: CASE_ID,
  title: 'Кнопка Add tokens открывает окно добавления токенов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Аккаунта "Test Only Tech 1" на стенде нет, а поиск ищет только по email, поэтому техник ' +
          '"Test Only Tech 1" регистрируется на адресе MAIL_IMAP_USER с меткой +aa901152[-N]-<метка прогона> ' +
          'и ищется по этому адресу.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Таймаут теста: регистрация техника, письмо подтверждения и окно "ADD TOKENS". */
  testTimeoutMs: 480_000,
  /** Ожидание входа и загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  /** Данные страницы "Fill in to complete the registration" техника кейса. */
  technicianForm: { name: TECHNICIAN_NAME, phone: '+12025551152' },
  /** Ожидаемое содержимое окна "ADD TOKENS" (пункт 1.1). */
  expectedView: {
    title: 'ADD TOKENS',
    technicianEmailShown: true,
    currentBalance: true,
    tokensToAddField: true,
    tokensToAddHint: true,
    totalBalance: true,
    buttons: ['Cancel', 'Submit'],
  },
  texts: {
    title: 'ADD TOKENS',
    currentBalance: 'Current balance',
    tokensToAdd: 'Tokens to add',
    hint: 'To remove tokens, enter negative values',
    totalBalance: 'Total balance',
    cancel: 'Cancel',
    submit: 'Submit',
  },
};
