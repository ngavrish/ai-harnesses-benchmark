const CASE_ID = 'AA-900291-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900291-001: рейт-тег чужого профиля в папке Cal ID PUBLIC нельзя изменить. */
export const ECU_PROFILE_RATE_TAG_NOT_OWNER = {
  caseId: CASE_ID,
  title: 'Рейт-тег чужого профиля недоступен для изменения в папке Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Профиль, расшаренный техником B технику A, и его текущий рейт-тег. */
  profile: {
    name: 'AAT-REAL B rated',
    rate: 'Rate C',
  },
  restrictMessage: 'You cannot change the rate tag because you are not the owner of the profile.',
  testTimeoutMs: 180000,
  /** Пункт 1.1 Expected results; текст 1.2 приходит фикстурой expectedResult из uiExpectedResults.json. */
  expected: {
    restrictTooltip:
      '1.1 Рядом с рейт-тегом отображается тултип "You cannot change the rate tag because you are not the owner of the profile.".',
  },
};
