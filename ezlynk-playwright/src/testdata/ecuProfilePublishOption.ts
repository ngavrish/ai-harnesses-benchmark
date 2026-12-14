const CASE_ID = 'AA-900299-001';

/** Данные кейса AA-900299-001: опция "Publish" в меню 3dot есть только у draft ECU-профиля. */
export const ECU_PROFILE_PUBLISH_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Publish" в меню 3dot доступна только draft ECU-профилю',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Public-профиль в папке Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC. */
  publicProfileName: 'AAT-REAL ECMTCM public',
  /** Draft-профиль в папке Cal ID F_SUPERDUTY_1112_67LCA вкладки DRAFT. */
  draftProfileName: 'AAT-REAL AA-900675 copy',
  profileRowTestIdPrefix: 'ecu_profile_id_',
  publishOption: 'Publish',
  loadTimeoutMs: 60000,
  /** Вход и загрузка двух списков папки бывают дольше минуты каждое. */
  testTimeoutMs: 600000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
  },
};
