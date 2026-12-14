const CASE_ID = 'AA-900256-001';

/** Данные кейса AA-900256-001: прокрутка списка папок Cal ID на вкладках "PUBLIC (N)" и "DRAFT (M)". */
export const ECU_PROFILE_CAL_ID_SCROLL = {
  caseId: CASE_ID,
  title: 'Список папок Cal ID прокручивается на вкладках "PUBLIC (N)" и "DRAFT (M)"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Сортировка таблицы Cal ID по умолчанию — для независимого запроса списка к API. */
  listQuery: 'sortBy=calid&sortDir=asc',
  /** Один поворот колеса мыши: повторяется, пока не подгрузится следующая порция. */
  wheelStepPx: 600,
  loadTimeoutMs: 60000,
  /** Сколько ждать появления следующей порции строк после одного поворота колеса. */
  scrollWaitMs: 5000,
  /** Вход ждёт список клиентов до 180 с, остальные ожидания — до 60 с каждое. */
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicScrolled:
      '1.1 В видимой области появляются следующие папки Cal ID без изменения порядка записей.',
    draftOpened: '2.1 Открывается вкладка "DRAFT (M)".',
    draftScrolled:
      '3.1 В видимой области появляются следующие папки Cal ID без потери или дублирования записей.',
  },
};
