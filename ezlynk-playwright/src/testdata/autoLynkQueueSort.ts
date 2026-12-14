const CASE_ID = 'AA-900894-001';

/** Ключ сортировки столбца QUEUE: так его называют адрес страницы и API списка. */
export type QueueSortKey = 'value' | 'queueType' | 'isAutoSharingEnabled';

/** Направление сортировки списка. */
export type QueueSortDirection = 'asc' | 'desc';

/** Столбец списка QUEUE: видимый заголовок, ключ сортировки и пункт ожидаемого результата. */
export type QueueSortColumn = { name: string; sortBy: QueueSortKey; expected: string };

/** Данные кейса AA-900894-001: сортировка столбцов вкладки "QUEUE" раздела "Auto Lynk". */
export const AUTO_LYNK_QUEUE_SORT = {
  caseId: CASE_ID,
  title: 'Сортировка столбцов "QUEUE" упорядочивает записи',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Записи PREP-AL-1: Send & Receive с Auto Share ON и Receive Only с Auto Share OFF. */
  prepVins: ['1FT7W2BT3BEA99001', '1FT7W2BT5BEA99002'],
  /** Шаги 1–2 кейса по порядку. */
  leadingColumns: [
    {
      name: 'VIN / Agent SN',
      sortBy: 'value',
      expected:
        '1.1 Записи упорядочены по значениям столбца "VIN / Agent SN" в выбранном направлении.',
    },
    {
      name: 'Lynk Capability',
      sortBy: 'queueType',
      expected:
        '2.1 Записи упорядочены по значениям столбца "Lynk Capability" в выбранном направлении.',
    },
  ] satisfies QueueSortColumn[],
  /** Шаг 3 кейса; его пункт 3.1 — финальная проверка сценария. */
  autoShareColumn: {
    name: 'Auto Share Profiles',
    sortBy: 'isAutoSharingEnabled',
    expected:
      '3.1 Записи упорядочены по значениям столбца "Auto Share Profiles" в выбранном направлении.',
  } satisfies QueueSortColumn,
  /** Тип линка — текст подсказки значка "Lynk Capability" после "for". */
  capabilityPattern: /\bfor\s+(?<capability>.+?)\s*$/u,
  /** Значение "Auto Share Profiles" включённого Auto Share: "ON" и тег тарифа. */
  autoShareOnPattern: /^\s*ON\b/u,
  /** Максимум кликов по заголовку в Cleanup, чтобы вернуть исходное направление. */
  restoreClicksLimit: 3,
};
