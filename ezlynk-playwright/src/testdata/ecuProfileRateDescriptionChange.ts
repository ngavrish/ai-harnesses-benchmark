const CASE_ID = 'AA-900292-002';

/**
 * Данные кейса AA-900292-002: владелец заменяет описание рейт-тега "Rate B" для всех своих профилей.
 * Профили, рейт-тег, маршруты и API общие с AA-900292-001 (ecuProfileRateDescriptionAdd.ts).
 */
export const ECU_PROFILE_RATE_DESCRIPTION_CHANGE = {
  caseId: CASE_ID,
  title: 'Владелец изменяет описание рейт-тега для всех своих профилей',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Описание "Rate B", заданное в Preconditions. */
  initialDescription: 'AA-900292-description-a',
  /** Описание, на которое техник A заменяет исходное на шаге 4. */
  changedDescription: 'AA-900292-description-b',
  /**
   * Пункты Expected results кейса, которые отличаются от AA-900292-001; 1.1, 2.1, 3.1 совпадают.
   * Пункт 5.4 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    modalClosed: '5.1 Модальное окно закрывается.',
    allOwnProfiles:
      '5.2 Описание изменяется на "AA-900292-description-b" у всех собственных ECU-профилей с этим рейт-тегом.',
    everywhere:
      '5.3 Изменение отображается в дропдауне рейт-тегов, в списке профилей Cal ID и на вкладке "INFO".',
  },
};
