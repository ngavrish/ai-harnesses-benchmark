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

const CASE_ID = 'AA-901308-001';

/** Направление сортировки списка. */
export type AppsSortDirection = 'asc' | 'desc';

/** Данные кейса AA-901308-001: сортировка вкладки "APPS" по умолчанию. */
export const APPS_DEFAULT_SORT = {
  caseId: CASE_ID,
  title:
    'Список версий на вкладке "APPS" по умолчанию отсортирован по "Release Date" с новыми версиями сверху',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  loginTimeoutMs: 60000,
  routes: {
    portal: '/wp/',
    apps: '/wp/ezlynk-display/versions/apps',
  },
  api: {
    /** Список версий приложения вкладки "APPS" (бесконечная прокрутка: skip/take). */
    list: '/api/admin/EZLynkDisplay/apps',
  },
  /** Приложение "EZ LYNK ELD" в выпадающем списке вкладки "APPS". */
  applicationName: 'EZ LYNK ELD',
  /** Данные кейса: у приложения несколько версий — иначе порядок ничего не доказывает. */
  minVersions: 2,
  /** Заголовок столбца даты релиза. */
  releaseDateColumn: 'Release Date',
  /** Ожидаемая сортировка по умолчанию: ключ адреса/API и направление (новые сверху). */
  defaultSort: { sortBy: 'releaseDate', sortDir: 'desc' as AppsSortDirection },
  /** Шаг прокрутки колесом, после которого бесконечная прокрутка подгружает следующую порцию. */
  scrollStepPx: 5000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    sortedByReleaseDate: '1.1 По умолчанию записи отсортированы по "Release Date".',
    newestOnTop: '1.2 Самые новые версии расположены вверху списка.',
  },
};
