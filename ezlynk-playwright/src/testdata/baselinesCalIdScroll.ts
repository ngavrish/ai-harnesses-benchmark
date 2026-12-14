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

const CASE_ID = 'AA-901170-001';

/** Данные кейса AA-901170-001: прокрутка списка Cal ID на вкладке "BASELINES". */
export const BASELINES_CAL_ID_SCROLL = {
  caseId: CASE_ID,
  title:
    'Прокрутка списка Cal ID на вкладке "BASELINES" не теряет, не дублирует и не переставляет записи',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Размер окна браузера: при 720 px видно 9 строк списка из сотен. */
  viewport: { width: 1280, height: 720 },
  menu: {
    /** Пункт меню администратора, видимый сразу после входа. */
    supportLogs: 'a.sidebar-item[href="/wp/log/support/list"]',
    vehicleConfiguration: 'Vehicle Configuration',
    baselinesAndConfigurations: 'a[href="/wp/administration/ecuProfile/"]',
  },
  routes: {
    baselines: '/wp/administration/ecuProfile/baselines',
  },
  api: {
    /** Список Cal ID вкладки "BASELINES": порции skip/take. */
    list: '/api/admin/ECUProfile/Baseline/list',
  },
  /** Расстояние одного шага колеса мыши при прокрутке списка, px. */
  wheelStepPx: 600,
  loginTimeoutMs: 60000,
  /** Прокрутка всего списка (около 500 записей порциями по 15) занимает до 1 мин. */
  scrollTimeoutMs: 240000,
  testTimeoutMs: 420000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    scrolled: '1.1 Видимая часть списка меняется: список прокручен.',
    visibleChanged: '1.1 Видимая часть списка меняется: прежние видимые записи ушли из окна.',
    orderKept:
      '1.1 Существующие записи не пропадают и не меняют порядок: зафиксированные Cal ID на прежних местах.',
    noDuplicates:
      '1.1 Видимая часть списка меняется; существующие записи не пропадают, не дублируются и не меняют порядок.',
  },
};
