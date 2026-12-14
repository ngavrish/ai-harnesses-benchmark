/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900461-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const HOUR_MS = 60 * 60 * 1000;

/** Техник кейса: A — автор удаляемого demo-профиля, B — второй независимый техник. */
export type DemoExpiryTechnician = 'TECH_A' | 'TECH_B';

/** Данные кейса AA-900461-001: demo-профиль удаляется через 48 часов, оба техника создают новые. */
export const DEMO_EXPIRY_RECREATION = {
  caseId: CASE_ID,
  title: 'Через 48 часов demo-профиль удаляется без блокировки нового создания',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Baseline-профиль A тестового Cal ID (только ECM-файл). */
  baselineA: 'AAtool_test_1(22.01)',
  /** Конфигурация A: Default ECM, видна обоим техникам. */
  configA: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
  viewDemoOption: 'View demo',
  /** Заголовки шагов визарда в DOM; заглавные буквы рисует CSS. */
  stepTitles: {
    vehicles: '1. Review applicable vehicles',
    binary: '2. Select demo binary',
    configuration: '3. Select configuration',
    viewDemo: '4. View demo',
  },
  editorTitle: 'ECU EDITOR',
  disclaimerTitle: 'DISCLAIMER',
  /** Текст плейсхолдера страницы несуществующего demo-профиля. */
  notFoundText: "Ooops, this page doesn't seem to exist",
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    editor: '/wp/ecueditor/',
    onboarding: '/wp/onboarding',
  },
  api: {
    /** GET {profileMaps}{id}: 200 — demo-профиль есть, 400 {"error":"not_found"} — удалён. */
    profileMaps: '/api/ECUProfileMaps/',
    /** Ответ 200 — у сеанса есть аутентифицированная сессия. */
    sessionInfo: '/api/web-application/operation/info',
    /** Ответы, без тел которых визард игнорирует "Next" шага 1. */
    wizardLoads: [`/api/calIds/${CAL_ID}/myEcuMapConfigs`, `/api/ECUProfile/Baseline/${CAL_ID}`],
  },
  /** Код и тело ответа API для удалённого demo-профиля. */
  deletedStatus: 400,
  deletedError: 'not_found',
  /** Коды ответа API без аутентифицированной сессии (кроме переадресаций 3xx). */
  sessionLostStatuses: [401, 403, 419],
  /** Адрес стенда и учётные данные техников читаются только из окружения. */
  credentials: {
    /**
     * Адрес стенда.
     * @returns Значение WEB_BASE_URL.
     */
    get baseUrl(): string {
      return readRequiredEnv('WEB_BASE_URL');
    },
    /**
     * Учётные данные техника A.
     * @returns Email и пароль техника A.
     */
    get TECH_A(): { email: string; password: string } {
      return {
        email: readRequiredEnv('TECH_A_EMAIL'),
        password: readRequiredEnv('TECH_A_PASSWORD'),
      };
    },
    /**
     * Учётные данные техника B.
     * @returns Email и пароль техника B.
     */
    get TECH_B(): { email: string; password: string } {
      return {
        email: readRequiredEnv('TECH_B_EMAIL'),
        password: readRequiredEnv('TECH_B_PASSWORD'),
      };
    },
  },
  logInButton: 'Log in',
  accessNow: 'Access now',
  loginTimeoutMs: 90000,
  /** "Open" создаёт demo-профиль на стенде около 4–7 с. */
  demoOpenTimeoutMs: 60000,
  /** app-button теряет повторное нажатие раньше этой задержки. */
  buttonClickDelayMs: 300,
  hourMs: HOUR_MS,
  /** Срок жизни demo-профиля из шага 1. */
  lifetimeMs: 48 * HOUR_MS,
  /** Допуск часов: удаление раньше 48 часов минус допуск считается преждевременным. */
  clockToleranceMs: 5 * 60 * 1000,
  /** Запас ожидания удаления после 48 часов (фоновая задача стенда). */
  graceMs: 2 * HOUR_MS,
  /** Интервал опроса API demo-профиля во время ожидания. */
  pollIntervalMs: 10 * 60 * 1000,
  /** Таймаут теста: подготовка, 48 часов с запасом, создание двух demo-профилей и Cleanup. */
  testTimeoutMs: 52 * HOUR_MS,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    deleted: '1.1 Система автоматически удаляет тестовый demo ECU-профиль.',
    notFound:
      '2.1 Открывается страница "ECU EDITOR" с плейсхолдером "Ooops, this page doesn\'t seem to exist".',
    firstBinary: '5.1 На шаге "2. Select demo binary" первому технику доступен baseline-профиль A.',
    firstConfig: '7.1 На шаге "3. Select configuration" первому технику доступна конфигурация A.',
    firstDemo:
      '10.1 В той же вкладке открывается "ECU EDITOR" для нового demo ECU-профиля первого техника с модальным окном "DISCLAIMER".',
    secondBinary:
      '13.1 На шаге "2. Select demo binary" второму технику доступен baseline-профиль A независимо от удаления предыдущего demo ECU-профиля первого техника и создания нового.',
    secondConfig: '15.1 На шаге "3. Select configuration" второму технику доступна конфигурация A.',
    secondDemo:
      '18.1 В той же вкладке открывается "ECU EDITOR" для demo ECU-профиля второго техника с модальным окном "DISCLAIMER".',
  },
};
