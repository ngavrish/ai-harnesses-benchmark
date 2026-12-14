import { ECU_PROFILE_RATE_DESCRIPTION_CHANGE } from './ecuProfileRateDescriptionChange.js';

const CASE_ID = 'AA-900292-003';

/**
 * Данные кейса AA-900292-003: владелец удаляет описание рейт-тега "Rate B" у всех своих профилей.
 * Профили, рейт-тег, маршруты и API общие с AA-900292-001 (ecuProfileRateDescriptionAdd.ts).
 */
export const ECU_PROFILE_RATE_DESCRIPTION_REMOVE = {
  caseId: CASE_ID,
  title: 'Владелец удаляет описание рейт-тега у всех своих профилей',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Описание "Rate B", заданное в Preconditions и удаляемое на шаге 4. */
  initialDescription: ECU_PROFILE_RATE_DESCRIPTION_CHANGE.changedDescription,
  /** Описания кейсов AA-900292-001…003 (a и b), которые остаются после прерванного прогона. */
  leftoverDescriptions: [
    ECU_PROFILE_RATE_DESCRIPTION_CHANGE.initialDescription,
    ECU_PROFILE_RATE_DESCRIPTION_CHANGE.changedDescription,
  ],
  /**
   * Пункты Expected results кейса, которые отличаются от AA-900292-001; 1.1, 2.1, 3.1 совпадают.
   * Пункт 5.4 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    modalClosed: '5.1 Модальное окно закрывается.',
    allOwnProfiles: '5.2 Описание удаляется у всех собственных ECU-профилей с этим рейт-тегом.',
    everywhere:
      '5.3 Изменение отображается в дропдауне рейт-тегов, в списке профилей Cal ID и на вкладке "INFO".',
  },
};
