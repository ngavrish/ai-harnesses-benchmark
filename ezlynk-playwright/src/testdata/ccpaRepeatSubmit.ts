import { createRunEmail, createRunName } from './runData.js';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-901127-001';

/** Данные кейса AA-901127-001: повторная отправка формы CCPA с теми же "Name" и "Email". */
export const CCPA_REPEAT_SUBMIT = {
  caseId: CASE_ID,
  title: 'Повторная отправка формы с теми же "Name" и "Email" доступна',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные сотрудника поддержки и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('SUPPORT_EMAIL'),
      password: readRequiredEnv('SUPPORT_PASSWORD'),
    };
  },
  /**
   * Заявка кейса: "Name" из кейса и plus-адрес ящика с меткой кейса, оба с меткой прогона.
   * Одна и та же пара используется в Preconditions и в шаге 1.
   */
  request: {
    name: createRunName('AA-901127 name'),
    email: createRunEmail('aa901127'),
  },
  routes: {
    supportStart: '/wp/firmware/',
    ccpaForm: '/ccpa/doNotSellMyPersonalInformation',
  },
  api: { ccpa: '/api/ccpa' },
  /** Первая строка страницы подтверждения отправленной заявки. */
  submittedMessage: 'Your request has been submitted.',
  loginTimeoutMs: 60000,
  requestTimeoutMs: 30000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: '2.1 Повторная отправка формы с теми же "Name" и "Email" доступна.',
};
