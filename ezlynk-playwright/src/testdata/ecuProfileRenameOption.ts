const CASE_ID = 'AA-900303-001';

/** Данные кейса AA-900303-001: опция "Rename" в меню 3dot доступна только владельцу ECU-профиля. */
export const ECU_PROFILE_RENAME_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Rename" доступна только владельцу ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  renameOption: 'Rename',
  /** Последний пункт меню 3dot каждого профиля кейса: по нему видно, что дропдаун дорисован. */
  lastMenuItem: 'Delete',
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
  },
};
