import { readRunTag } from './runData.w5.js';
const CASE_ID = 'AA-900113-001';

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
 * Строит Email техника кейса: {{MAIL_LOCAL}}+aa900113[-N]-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой» на домене MAIL_IMAP_USER
 * приходят в тот же ящик (подготовка, context/README). Суффикс -N (с 2) — запасные адреса,
 * если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return `${local}+aa900113${suffix}-${readRunTag()}@${domain}`;
}

/** Данные кейса AA-900113-001: плейсхолдер пустого списка кастомеров нового техника. */
export const CUSTOMERS_EMPTY_LIST = {
  caseId: CASE_ID,
  title: 'Пустой список кастомеров отображает точный плейсхолдер',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник кейса регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900113[-N]-<метка прогона>.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Сколько адресов техника перебирать в поисках пригодного. */
  maxEmailAttempts: 10,
  /** Таймаут теста: регистрация техника, письмо подтверждения и регистрационная форма. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страницы портала техника (список, данные пользователя, спиннер). */
  pageLoadTimeoutMs: 60_000,
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    technicianCreate: '/wp/technician/create',
  },
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  technicianRole: 'technician',
  technicianRequest: { path: '/api/web-application/operation/confirm-technician', method: 'POST' },
  customerListRequest: { path: '/api/Customer/list', method: 'GET' },
  form: {
    name: 'AA-900113 tech',
    phone: '+12025550113',
  },
  texts: {
    emptyPlaceholder: 'The customers list is empty',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    placeholder: '1.1 На странице отображается плейсхолдер "The customers list is empty".',
  },
};
