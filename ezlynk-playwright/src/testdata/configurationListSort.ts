const CASE_ID = 'AA-900629-001';

/** Столбец списка "Configurations": видимое название, ключ сортировки, поле строки и пункт кейса. */
export type ConfigurationSortColumn = {
  name: string;
  sortBy: string;
  cell: string;
  expected: string;
};

/** Направление сортировки списка. */
export type ConfigurationSortDirection = 'asc' | 'desc';

/** Данные кейса AA-900629-001: сортировка списка "Configurations" техника A по столбцам. */
export const CONFIGURATION_LIST_SORT = {
  caseId: CASE_ID,
  title: 'Сортировка по столбцам упорядочивает список конфигураций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  api: {
    /** Список конфигураций: порции skip/take в сортировке sortBy/sortDir. */
    configurations: '/api/ecuMapConfigs',
  },
  /** Сохранённые параметры таблиц в localStorage и ключ таблицы конфигураций. */
  storage: { key: 'ng2Storage.table-params', table: 'ConfigsListComponent' },
  /** Шаги кейса: заголовки столбцов в порядке нажатия. */
  columns: {
    name: {
      name: 'Configuration Name',
      sortBy: 'name',
      cell: '.name-cell-title',
      expected: '1.1 Конфигурации упорядочены по "Configuration Name" в выбранном направлении.',
    },
    type: {
      name: 'Type',
      sortBy: 'type',
      cell: '.type-cell',
      expected: '2.1 Конфигурации упорядочены по "Type" в выбранном направлении.',
    },
    module: {
      name: 'Module',
      sortBy: 'module',
      cell: '.module-cell',
      expected: '3.1 Конфигурации упорядочены по "Module" в выбранном направлении.',
    },
  } satisfies Record<string, ConfigurationSortColumn>,
  /**
   * Порядок значений Type и Module по возрастанию: Type — внутренний порядок типов
   * (как "Transaction Type", ответ заказчика F.92), Module — ECM, затем TCM.
   */
  valueOrder: {
    type: ['Default', 'Extended', 'Custom'],
    module: ['ECM', 'TCM'],
  } as Record<string, string[]>,
  /** Локаль сравнения имён; дефис и апостроф в сравнении имён не учитываются. */
  collatorLocale: 'en',
  ignoredNameCharacters: /[-']/gu,
  /** Класс стрелки заголовка при сортировке по возрастанию. */
  ascendingIndicatorClass: 'icon-dropdown-icon-up-icon',
  /** Предел догрузок порций списка — защита от бесконечного цикла. */
  maxPortions: 40,
  loadTimeoutMs: 60000,
  testTimeoutMs: 300000,
};
