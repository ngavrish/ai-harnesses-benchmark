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

const CASE_ID = 'AA-901253-001';

/** Данные кейса AA-901253-001: прокрутка списка раздела "Release Notes (What's New)". */
export const RELEASE_NOTES_SCROLL = {
  caseId: CASE_ID,
  title: 'Прокрутка списка Release Notes не теряет, не дублирует и не переставляет записи',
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
  /** Размер окна браузера: при 720 px видно около 6 строк списка из нескольких десятков. */
  viewport: { width: 1280, height: 720 },
  menu: {
    /** Пункт меню администратора, видимый сразу после входа. */
    supportLogs: 'a.sidebar-item[href="/wp/log/support/list"]',
    generalSettings: 'General Settings',
    releaseNotes: 'a[href="/wp/administration/release-notes"]',
  },
  routes: {
    releaseNotes: '/wp/administration/release-notes/',
  },
  api: {
    /** Список записей вкладки раздела Release Notes: порции skip/take. */
    listPrefix: '/api/admin/release-notes/',
  },
  /** Число первых ячеек строки, составляющих ключ записи: Version, Platform, Date Added. */
  keyCellCount: 3,
  /** Расстояние одного шага колеса мыши при прокрутке списка, px. */
  wheelStepPx: 600,
  loginTimeoutMs: 60000,
  scrollTimeoutMs: 120000,
  testTimeoutMs: 300000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    scrolled: '1.1 Видимая часть списка меняется: список прокручен.',
    visibleChanged: '1.1 Видимая часть списка меняется: прежние видимые записи ушли из окна.',
    orderKept:
      '1.1 Существующие записи не пропадают и не меняют порядок: зафиксированные записи на прежних местах.',
    noDuplicates:
      '1.1 Видимая часть списка меняется; существующие записи не пропадают, не дублируются и не меняют порядок.',
  },
};
