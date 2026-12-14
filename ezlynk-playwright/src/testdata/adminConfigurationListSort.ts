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

const CASE_ID = 'AA-901173-001';

/** Столбец списка конфигураций: подпись заголовка и ключ sortBy в адресе и запросе списка. */
export type ConfigurationSortColumn = { name: string; sortBy: string };

/** Данные кейса AA-901173-001: сортировка списка конфигураций администратора по столбцам. */
export const ADMIN_CONFIGURATION_LIST_SORT = {
  caseId: CASE_ID,
  title: 'Конфигурации вкладки "CONFIGURATIONS" сортируются по "Configuration name" и "Type"',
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
  routes: {
    /** Вкладка "CONFIGURATIONS" раздела "Baselines & Configurations". */
    configurations: '/wp/administration/ecuProfile/configurations',
  },
  api: {
    /** Список конфигураций администратора: отдаёт весь список одним ответом. */
    list: '/api/admin/ECUProfile/Configuration/list',
  },
  /** Ключ localStorage, где приложение хранит сортировку таблиц. */
  storageKey: 'ng2Storage.table-params',
  /** Столбцы шагов 1–2 в порядке кейса. */
  columns: {
    name: { name: 'Configuration Name', sortBy: 'name' },
    type: { name: 'Type', sortBy: 'type' },
  } satisfies Record<string, ConfigurationSortColumn>,
  /** Порядок значений "Type" при сортировке по возрастанию. */
  typeOrder: ['ECM', 'TCM'],
  /** Сколько раз Cleanup нажимает заголовок, чтобы вернуть исходную сортировку. */
  maxRestoreClicks: 3,
  loadTimeoutMs: 60_000,
  testTimeoutMs: 240_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    name: '1.1 Конфигурации упорядочены по значению "Configuration name" в выбранном направлении; набор записей не меняется.',
    type: '2.1 Конфигурации упорядочены по значению "Type" в выбранном направлении; набор записей не меняется.',
  },
};
