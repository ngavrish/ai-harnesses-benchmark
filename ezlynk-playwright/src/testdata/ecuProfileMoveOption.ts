const CASE_ID = 'AA-900301-001';

/** Данные кейса AA-900301-001: опция "Move" в меню 3dot есть у public- и draft ECU-профиля. */
export const ECU_PROFILE_MOVE_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Move" в меню 3dot доступна для public- и draft ECU-профилей',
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
  moveOption: 'Move',
  loadTimeoutMs: 60000,
  /** Вход и загрузка двух списков папки бывают дольше минуты каждое. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
  },
};
