const CASE_ID = 'AA-900892-001';

/** Данные кейса AA-900892-001: фильтр "Agent SN" и VIN в поиске "QUEUE" — плейсхолдер вместо таблицы. */
export const AUTO_LYNK_FILTER_MISMATCH = {
  caseId: CASE_ID,
  title: 'Фильтр "Agent SN" и VIN в поиске "QUEUE" показывают плейсхолдер "No items to display"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** VIN-запись PREP-AL-1 (Send & Receive); она же — поисковый запрос шага 2. */
  vin: '1FT7W2BT3BEA99001',
  /** Быстрый фильтр шага 1: текст кнопки вида "Agent SN (0)". */
  agentSnFilter: /^\s*Agent SN\s*\(\d+\)\s*$/,
  /** Быстрый фильтр "VIN" со счётчиком не меньше 1: VIN-запись по запросу существует. */
  vinFilterWithMatch: /^\s*VIN\s*\(\s*[1-9]\d*\s*\)\s*$/,
  placeholderTitle: /^\s*No items to display\s*$/,
  placeholderMessage: /^\s*No items found to match specified filters\.\s*$/,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    placeholder:
      '2.1 Вместо таблицы отображается плейсхолдер "No items to display" с пояснением, что автолинков, ' +
      'подходящих под выбранные фильтры, нет ("No items found to match specified filters."), ' +
      'хотя автолинк VIN 1FT7W2BT3BEA99001 в "QUEUE" есть.',
  },
};
