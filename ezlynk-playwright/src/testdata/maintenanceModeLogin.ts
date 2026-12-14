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

const CASE_ID = 'AA-901213-001';

/** Данные кейса AA-901213-001: вход техника и кастомера без разрешения во время "Maintenance mode". */
export const MAINTENANCE_MODE_LOGIN = {
  caseId: CASE_ID,
  title: 'Во время "Maintenance mode" вход техника или кастомера без разрешения не выполняется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get technicianCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TEST_PASSWORD'),
    };
  },
  /** Пароль кастомера: логин регистрируется с паролем кейса. */
  get customerPassword() {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /** Метка plus-адреса кастомера без разрешения (к ней добавляется метка прогона). */
  customerEmailTag: 'aa901213-cust',
  logInButton: 'Log in',
  /** Заголовок экрана технических работ (верхний регистр задаёт CSS). */
  maintenanceHeader: /cloud temporarily unavailable/i,
  routes: {
    login: '/account/login',
    maintenance: '/account/maintenance',
    portal: '/wp/',
  },
  api: {
    login: '/api/account/login',
  },
  /** Задержка, до которой кнопка "Log in" не обрабатывает нажатие. */
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60000,
  testTimeoutMs: 360000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    technician: '2.1 Вход техника без разрешения не выполняется.',
    customer: '3.1 Вход кастомера без разрешения не выполняется.',
  },
};
