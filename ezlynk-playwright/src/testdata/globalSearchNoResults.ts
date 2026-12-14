const CASE_ID = 'AA-900999-001';

/** Данные кейса AA-900999-001: плейсхолдер "No results to display", если глобальный поиск ничего не нашёл. */
export const GLOBAL_SEARCH_NO_RESULTS = {
  caseId: CASE_ID,
  title: 'Если ничего не найдено, отображается плейсхолдер "No results to display"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Медленный стенд: вход и первая загрузка портала занимают до минуты. */
  testTimeoutMs: 180000,
  /** Поисковый запрос из Test Data кейса: ему не соответствует ни одна запись. */
  query: 'zzzzqq9',
  texts: {
    placeholderTitle: 'No results to display',
    placeholderMessage: 'No results found to match your search request.',
    /** Заголовок страницы в том виде, в котором его видит пользователь. */
    pageTitle: 'No Results Found',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    noResults:
      '2.1 Отображается плейсхолдер "No results to display" с пояснением "No results found to match your search request."; заголовок страницы — "No Results Found".',
  },
};
