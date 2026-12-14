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

const CASE_ID = 'AA-900997-001';

/** Данные кейса AA-900997-001: поле глобального поиска расширяется при открытии и закрывается крестиком. */
export const GLOBAL_SEARCH_EXPAND = {
  caseId: CASE_ID,
  title: 'Поле глобального поиска визуально расширяется при открытии и закрывается крестиком',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  /** Медленный стенд: вход и первая загрузка портала занимают до минуты. */
  testTimeoutMs: 180000,
  loginTimeoutMs: 60000,
  routes: { onboarding: '/wp/onboarding', customers: '/wp/customers' },
  texts: { logIn: 'Log in', accessNow: 'Access now', customersTitle: 'Customers' },
  /** Класс открытого (раскрытого) состояния контрола поиска. */
  focusedClass: /\bfocused\b/,
  /** Минимальный прирост ширины раскрытого контрола относительно свёрнутого, px. */
  minExpansionPx: 100,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    expanded: '1.1 Контрол поиска визуально расширяется в верхней панели.',
    closed: '2.1 Контрол поиска закрывается.',
  },
};
