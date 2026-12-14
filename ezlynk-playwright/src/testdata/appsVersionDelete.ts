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

const CASE_ID = 'AA-901319-001';

/** Имя версии создаваемых APK. */
const VERSION_NAME = '9013.19';

/**
 * Формирует префикс комментария версий кейса и варианта; по нему cleanup находит остатки запусков.
 * @returns Префикс вида "AA-901319-001 <вариант> run ".
 */
function formatCommentPrefix(): string {
  return `${CASE_ID} ${process.env.BENCH_VARIANT || 'local'} run `;
}

/**
 * Генерирует версии одного запуска: код компаньона случайный в [1e9, 1e9 + 999 999 000),
 * тестовая версия получает код + 1; комментарий — префикс кейса и варианта плюс код запуска.
 * @returns Версия-компаньон, тестовая версия и комментарий создаваемых версий.
 */
export function generateRunVersions() {
  const code = 1_000_000_000 + Math.floor(Math.random() * 999_999_000);
  return {
    companion: { versionName: VERSION_NAME, versionCode: code },
    testVersion: { versionName: VERSION_NAME, versionCode: code + 1 },
    privateComments: `${formatCommentPrefix()}${code}`,
  };
}

/** Данные кейса AA-901319-001: удаление версии приложения на вкладке "APPS" требует подтверждения. */
export const APPS_VERSION_DELETE = {
  caseId: CASE_ID,
  title:
    'Удаление версии приложения на вкладке "APPS" выполняется только после подтверждения в окне "Confirm deleting"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Префикс комментария версий кейса и варианта (для cleanup). */
  commentPrefix: formatCommentPrefix(),
  /** Код ошибки ответа DELETE для уже удалённой версии. */
  notFoundError: 'not_found',
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Тайм-аут теста: вход, два прохода мастера "Add version", удаление и cleanup. */
  testTimeoutMs: 240000,
  loginTimeoutMs: 60000,
  /** Ожидание загрузки APK, сохранения версии и удаления. */
  requestTimeoutMs: 60000,
  /** Ожидание реакции на один клик; потерянный клик повторяется. */
  clickTimeoutMs: 5000,
  routes: {
    portal: '/wp/',
    apps: '/wp/ezlynk-display/versions/apps',
  },
  api: {
    /** Список версий (GET, skip/take/applicationId), создание (POST) и удаление (DELETE /{id}). */
    apps: '/api/admin/EZLynkDisplay/apps',
    /** Предзагрузка APK для типа приложения "Test app" (id 6). */
    preupload: '/api/admin/EZLynkDisplay/appTypes/6/preupload',
    /** Свежий список версий "Test app" для проверки и cleanup. */
    list: '/api/admin/EZLynkDisplay/apps?sortBy=releaseDate&sortDir=desc&skip=0&take=100&applicationId=6',
  },
  /** Приложение "Test app" (не "EZ LYNK ELD": его версии проверяют соседние кейсы). */
  application: { name: 'Test app', id: 6, packageName: 'asdadads' },
  apkMimeType: 'application/vnd.android.package-archive',
  /** Окно подтверждения удаления. */
  deleteModal: {
    title: 'Confirm deleting',
    message: 'Are you sure you would like to delete this version? This cannot be undone.',
  },
  /** Суффиксы test-id элементов. */
  testIdSuffixes: { version: '_version', delete: '_delete', next: '_next' },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmation:
      '2.1 Появляется окно подтверждения; до подтверждения тестовая версия остаётся в списке.',
  },
};
