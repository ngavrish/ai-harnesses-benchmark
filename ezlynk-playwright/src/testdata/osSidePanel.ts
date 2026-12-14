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

const CASE_ID = 'AA-901321-001';

/** Данные кейса AA-901321-001: боковая панель версии ОС на вкладке "OPERATING SYSTEM". */
export const OS_SIDE_PANEL = {
  caseId: CASE_ID,
  title:
    'Боковая панель версии ОС показывает "Full update", "Release date", "Device", "Incremental updates", "Private comments", "Release notes" и "Build type" для сборки Userdebug',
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
    /** Вкладка "OPERATING SYSTEM" (подпись "Operating system", заглавные буквы через CSS). */
    os: '/wp/ezlynk-display/versions/firmwares',
  },
  api: {
    /** Список версий ОС вкладки "OPERATING SYSTEM" (бесконечная прокрутка: skip/take). */
    list: '/api/admin/EZLynkDisplay/firmware',
  },
  /** Подпись вкладки кейса (сравнивается без учёта регистра). */
  osTabTitle: 'OPERATING SYSTEM',
  /** Устройство "bengal" в выпадающем списке вкладки "OPERATING SYSTEM". */
  deviceName: 'bengal',
  /** Тип сборки тестовой версии ОС кейса. */
  buildType: 'Userdebug',
  /** Название столбца с датой релиза в заголовке списка. */
  releaseDateColumn: 'Release Date',
  /** Формат даты релиза в списке и панели (стенд: "6/16/26 8:48 AM"): непустая дата, а не пустая строка. */
  releaseDatePattern: /^\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2} [AP]M$/,
  /** Подписи пар "ключ — значение" боковой панели. */
  pairKeys: {
    fullUpdate: 'Full update',
    releaseDate: 'Release date',
    device: 'Device',
    incrementalUpdates: 'Incremental updates',
    buildType: 'Build type',
  },
  /** Заголовки разделов боковой панели с текстовыми полями. */
  sectionTitles: { privateComments: 'Private comments', releaseNotes: 'Release notes' },
  /** Суффиксы test-id элементов боковой панели. */
  testIdSuffixes: {
    fullUpdate: '_full-update',
    releaseDate: '_release-date',
    device: '_device',
    incrementalUpdates: '_incremental-updates',
    buildType: '_build-type',
    privateComments: '_private-comments',
    releaseNotes: '_release-notes',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    panelFields:
      '1.1 Отображаются "Full update", "Release date", "Device", "Incremental updates", "Private comments" и "Release notes".',
    buildType:
      '1.2 Для тестовой версии ОС (тип сборки Userdebug) дополнительно отображается поле "Build type".',
  },
};
