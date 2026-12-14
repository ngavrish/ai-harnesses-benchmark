const CASE_ID = 'AA-901003-001';

/** Данные кейса AA-901003-001: переход из результата глобального поиска во вкладку "QUEUE". */
export const GLOBAL_SEARCH_QUEUE_VIN = {
  caseId: CASE_ID,
  title:
    'Переход из результата поиска в "QUEUE" показывает только найденную запись с подсвеченным VIN или Agent SN',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** VIN записи QUEUE из Preconditions; он же — запрос глобального поиска шага 1. */
  vin: '1FT7W2BT4GEC91003',
  routes: {
    customers: '/wp/customers',
    search: '/wp/search',
  },
  api: {
    globalSearch: '/api/GlobalSearch',
  },
  /** Тип строки результата глобального поиска для записи QUEUE. */
  queueResultType: /^\s*In Auto Lynk Queue\s*$/,
  /** Класс голубой подсветки найденного значения. */
  blueHighlightClass: /\bg-mark-highlight-blue\b/,
  /** Голубой фон подсветки на стенде. */
  blueHighlightColor: 'rgb(0, 255, 255)',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    onlyFound: '2.1 В таблице "QUEUE" отображается только найденная запись.',
    searchValue:
      '2.2 В поле поиска по таблице отображается VIN 1FT7W2BT4GEC91003, по которому найдена запись.',
    highlighted: '2.3 VIN в таблице подсвечен голубым.',
  },
};
