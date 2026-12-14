const CASE_ID = 'AA-900935-001';

/** Данные кейса AA-900935-001: поиск без совпадений во вкладке "QUEUE" раздела "Auto Lynk". */
export const AUTO_LYNK_QUEUE_SEARCH = {
  caseId: CASE_ID,
  title: 'Поиск без совпадений показывает плейсхолдер "No items to display"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  vin: '1FT7W2BT1BEA00935',
  /** Поисковый запрос, которого нет ни у одного VIN или Agent SN. */
  searchQuery: 'zzzzqq9',
  searchPlaceholder: 'All VINs / Agent SNs',
  /** Быстрые фильтры списка: текст кнопки вида "VIN (0)" / "Agent SN (0)". */
  quickFilters: [/^\s*VIN\s*\(\d+\)\s*$/, /^\s*Agent SN\s*\(\d+\)\s*$/],
  emptyPlaceholder: /^\s*No items to display\s*$/,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noItems: '1.1 Отображается плейсхолдер "No items to display".',
  },
};
