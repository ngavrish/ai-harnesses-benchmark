const CASE_ID = 'AA-900645-001';

/** Направление сортировки таблицы профилей. */
export type ProfilesSortDirection = 'asc' | 'desc';

/** Сортируемый столбец таблицы профилей: видимое название, ключ sortBy и ячейка значения в строке. */
export type ProfilesSortColumn = {
  name: string;
  sortBy: string;
  valueSelector: string;
  /** На стенде в столбце есть разные значения — без них проверка порядка пустая. */
  expectsDifferentValues: boolean;
};

const nameColumn: ProfilesSortColumn = {
  name: 'Name',
  sortBy: 'name',
  valueSelector: '.profile-name-link',
  expectsDifferentValues: true,
};

const calIdColumn: ProfilesSortColumn = {
  name: 'Cal ID',
  sortBy: 'calId',
  valueSelector: 'app-table-body-cell[test-id$="_cal-id"]',
  /** У всех профилей Ford на стенде один Cal ID; профиль с другим Cal ID через веб не создать. */
  expectsDifferentValues: false,
};

/**
 * Данные кейса AA-900645-001: сортировка по столбцам упорядочивает профили на вкладке "ECU PROFILES"
 * страницы default-конфигурации "Ford 2011-2012 6.7L PK/CC - Engine_081423" техника A.
 */
export const CONFIGURATION_ECU_PROFILES_SORT = {
  caseId: CASE_ID,
  title: 'Сортировка по столбцам упорядочивает профили на вкладке "ECU PROFILES"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-difference',
        description:
          'У конфигурации Ford на стенде не 7, а ~220 профилей (копии других прогонов), у всех один Cal ID ' +
          'F_SUPERDUTY_1112_67LCA. Порядок проверяется по всему подгруженному списку; для Cal ID — без ' +
          'требования разных значений.',
      },
    ],
  },
  config: {
    /** id default-конфигурации Ford на стенде: в списке "Configurations" она не на первой странице. */
    id: 954,
    name: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
  },
  /** Сортируемые столбцы таблицы профилей слева направо. */
  columns: [nameColumn, calIdColumn],
  /**
   * Строит путь вкладки "ECU PROFILES" конфигурации.
   * @param id Идентификатор конфигурации.
   * @returns Путь страницы портала.
   */
  buildEcuProfilesRoute(id: number): string {
    return `/wp/ecuMapConfigs/${id}/ecu-profiles`;
  },
  /**
   * Строит путь API списка профилей конфигурации.
   * @param id Идентификатор конфигурации.
   * @returns Путь запроса списка.
   */
  buildEcuProfilesApi(id: number): string {
    return `/api/ecuMapConfigs/${id}/ecuProfiles`;
  },
  ecuProfilesTabPattern: /^\s*ecu profiles \(\d+\)\s*$/i,
  /** Класс стрелки "вверх" у активного индикатора сортировки — направление asc. */
  ascIndicatorClass: 'icon-dropdown-icon-up-icon',
  /** Символы, которые стенд пропускает при сравнении названий (SQL word sort). */
  ignoredSortCharacters: /[-']/g,
  /** Размер порции списка при прокрутке. */
  pageSize: 15,
  /** Предел числа порций при подгрузке всего списка. */
  maxPages: 60,
  /** Значение проверки разных значений столбца, когда она не требуется. */
  notRequired: 'не требуется',
  /** Предел нажатий заголовка при возврате исходной сортировки. */
  restoreClicksLimit: 3,
  loadTimeoutMs: 60_000,
  /** Таймаут теста: вход и две полные подгрузки списка (~15 порций каждая). */
  testTimeoutMs: 300_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    columnSorted:
      '2.1 Профили расположены по значениям выбранного столбца в выбранном направлении сортировки.',
    everyColumnSorted:
      '3.1 Для каждого проверенного столбца профили расположены в выбранном порядке.',
  },
};
