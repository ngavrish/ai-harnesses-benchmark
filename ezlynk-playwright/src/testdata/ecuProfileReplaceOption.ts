const CASE_ID = 'AA-900305-001';

/** Данные кейса AA-900305-001: опция "Replace profile" в меню 3dot есть только у public ECU-профиля. */
export const ECU_PROFILE_REPLACE_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Replace profile" доступна только public ECU-профилю',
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
  replaceOption: 'Replace profile',
  /** Последний пункт меню 3dot любого профиля: когда он показан, дропдаун дорисован. */
  lastMenuItem: 'Delete',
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
