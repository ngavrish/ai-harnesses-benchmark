import { createRunEmail } from './runData.js';
const CASE_ID = 'AA-901153-001';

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
 * Строит Email техника кейса: {{MAIL_LOCAL}}+aa901153[-N]-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой» на домене MAIL_IMAP_USER
 * приходят в тот же ящик (подготовка, context/README). Суффикс -N (с 2) — запасные адреса,
 * если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  return createRunEmail(attempt > 1 ? `aa901153-${attempt}` : 'aa901153');
}

/** Данные кейса AA-901153-001: администратор AA добавляет технику 10 токенов в окне "ADD TOKENS". */
export const ADMIN_ADD_TOKENS = {
  caseId: CASE_ID,
  title: 'Положительное количество токенов добавляется выбранному технику',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник "AA-901153 tech" ' +
          'регистрируется и подтверждается на адресе MAIL_IMAP_USER с меткой +aa901153[-N]-<метка прогона>.',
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
  technicianForm: {
    name: 'AA-901153 tech',
    phone: '+12025551153',
  },
  /** Добавляемое количество токенов и значение для возврата баланса. */
  tokens: { add: 10, revert: -10 },
  routes: { search: '/wp/search', onboarding: '/wp/onboarding' },
  api: {
    /** POST /api/admin/Company/<id>/TokenBalance сохраняет изменение баланса. */
    tokenBalance: /^\/api\/admin\/Company\/[^/]+\/TokenBalance$/i,
  },
  texts: {
    logIn: 'Log in',
    technicianSection: 'Technician',
    addTokens: 'Add tokens',
    submit: 'Submit',
    currentBalance: 'Current balance',
    tokensLeft: 'Tokens left',
  },
};
