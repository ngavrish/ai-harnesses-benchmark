const CASE_ID = 'AA-901324-001';

/** Данные кейса AA-901324-001: сортировка вкладки "OPERATING SYSTEM" нажатием заголовка "Release Date". */
export const OS_RELEASE_DATE_SORT = {
  caseId: CASE_ID,
  title:
    'Нажатие заголовка "Release Date" на вкладке "OPERATING SYSTEM" упорядочивает версии ОС по дате релиза, повторное нажатие меняет направление',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Данные кейса: не меньше трёх версий ОС с попарно различными датами релиза. */
  minDistinctDates: 3,
  /** Ключ сортировки в адресе страницы и запросе списка. */
  sortBy: 'releaseDate',
  /** Селектор ячейки строки с версией ОС (fullUpdateVersion из ответа списка). */
  versionCellSelector: '.name',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    sortedByIndicator:
      '1.1 Версии ОС упорядочены по "Release date" в направлении, указанном индикатором сортировки столбца: при сортировке по убыванию самая новая версия наверху, при сортировке по возрастанию — самая старая.',
    reversed:
      '2.1 Направление сортировки меняется на противоположное; порядок версий обратный порядку шага 1.',
  },
};
