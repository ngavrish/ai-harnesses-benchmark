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

const CASE_ID = 'AA-900984-001';

/** Учётная запись одной браузерной сессии кейса. */
export type SessionAccount = {
  /** Имя переменной окружения с адресом входа (для отчёта, без значения). */
  account: string;
  email: string;
  password: string;
};

/** Данные кейса AA-900984-001: автоответчик, сохранённый техником, виден у техника и всех его эмплои. */
export const AUTORESPONDER_TECH_SYNC = {
  caseId: CASE_ID,
  /** Автоответчик техника A — общая настройка стенда, поэтому кейс идёт последовательно (@serial). */
  title: 'Изменения автоответчика, сохранённые техником, видны у техника и всех его эмплои @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес стенда читается только из окружения. */
  get baseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /**
   * Учётные записи сессий. Эмплои "+aa900984-emp" на стенде не создан, а новое приглашение на каждый прогон
   * копило бы эмплои у общего техника A без уборки; вместо него берётся уже активный эмплои техника A из .env
   * (подготовка по правилу context/README: суть Preconditions — активный эмплои техника A — сохраняется).
   */
  get accounts(): { technician: SessionAccount; employee: SessionAccount } {
    return {
      technician: {
        account: 'TECH_A_EMAIL',
        email: readRequiredEnv('TECH_A_EMAIL'),
        password: readRequiredEnv('TECH_A_PASSWORD'),
      },
      employee: {
        account: 'WEB_LOGIN_EMP2',
        email: readRequiredEnv('WEB_LOGIN_EMP2'),
        password: readRequiredEnv('WEB_PASSWORD_EMP2'),
      },
    };
  },
  message: 'AA-900984 auto reply',
  modalMarker: 'Enable autoresponder',
  modalTitle: /^\s*autoresponder\s*$/i,
  saveButton: /^\s*Save\s*$/,
  cancelButton: /^\s*Cancel\s*$/,
  logInButton: 'Log in',
  accessNow: /^\s*Access now\s*$/,
  routes: { onboarding: '/wp/onboarding', portal: /\/wp\// },
  api: { configuration: '/api/Chat/AutoresponderConfiguration' },
  viewport: { width: 1280, height: 720 },
  loginTimeoutMs: 60_000,
  /** Ожидание окна после одного нажатия значка: нажатие сразу после закрытия окна стенд иногда теряет. */
  openAttemptMs: 5_000,
  /** Два входа, две перезагрузки, сброс и пять открытий окна в двух браузерах. */
  testTimeoutMs: 300_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modalOpened: '1.1 Открывается окно "AUTORESPONDER".',
    technicianSaved: '4.1 У техника отображаются сохранённые текст и включённое состояние.',
    employeeSaved: '5.1 У эмплои отображаются тот же текст и включённое состояние.',
    technicianDisabled: '7.1 У техника переключатель выключен.',
    employeeDisabled: '8.1 У эмплои переключатель выключен.',
  },
};
