const CASE_ID = 'AA-900418-001';

/** Данные кейса AA-900418-001: дропдаун рейт-тегов показывает нередактируемые описания. */
export const ECU_PROFILE_RATE_DESCRIPTION_READ_ONLY = {
  caseId: CASE_ID,
  title: 'Дропдаун рейт-тегов показывает нередактируемые описания',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Список рейт-тегов, который визард получает от стенда. */
  ratesPath: '/api/ecuProfileRates',
  /** Элементы, означающие режим редактирования описания. */
  editableSelector: 'input, textarea, [contenteditable="true"], [contenteditable=""]',
  /** Теги полей ввода, на которых не должен оказаться фокус после нажатия описания. */
  editableTags: ['INPUT', 'TEXTAREA'],
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    descriptionsShown:
      '1.1 Для рейт-тегов с добавленными описаниями эти описания отображаются в дропдауне.',
    descriptionReadOnly:
      '2.1 Описание не переходит в режим редактирования и его текст не изменяется.',
  },
};
