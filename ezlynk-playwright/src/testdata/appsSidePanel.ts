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

const CASE_ID = 'AA-901310-001';

/** Данные кейса AA-901310-001: боковая панель версии приложения на вкладке "APPS". */
export const APPS_SIDE_PANEL = {
  caseId: CASE_ID,
  title:
    'Боковая панель версии приложения показывает название, версию, "Release date", "Private comments" и "Release notes"',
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
  /** Ожидание панели после одного клика по строке; потерянный клик повторяется. */
  rowClickTimeoutMs: 5000,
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
  /** Версия приложения "EZ LYNK ELD", которую выбирает кейс (текущая, с непустыми заметками). */
  version: '1.15.14.482',
  /** Название столбца с датой релиза в заголовке списка. */
  releaseDateColumn: 'Release Date',
  /** Формат даты релиза в списке и панели (стенд: "5/29/26 11:20 AM"): непустая дата, а не пустая строка. */
  releaseDatePattern: /^\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2} [AP]M$/,
  /** Подписи пар "ключ — значение" боковой панели. */
  pairKeys: { version: 'Version', releaseDate: 'Release date' },
  /** Заголовки разделов боковой панели с текстовыми полями. */
  sectionTitles: { privateComments: 'Private comments', releaseNotes: 'Release notes' },
  /** Суффиксы test-id элементов боковой панели. */
  testIdSuffixes: {
    version: '_version',
    releaseDate: '_release-date',
    privateComments: '_private-comments',
    releaseNotes: '_release-notes',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    headerName: '1.1 В заголовке боковой панели название выбранного приложения.',
    panelFields: '1.2 Отображаются версия, "Release date", "Private comments" и "Release notes".',
  },
};
