const CASE_ID = 'AA-900302-001';

/** Данные кейса AA-900302-001: опция "Delete" в меню 3dot есть у любого ECU-профиля. */
export const ECU_PROFILE_DELETE_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Delete" в меню 3dot доступна для любого ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Собственный public-профиль техника A в папке Cal ID вкладки PUBLIC. */
  publicProfile: { name: 'AAT-REAL ECMTCM 1', owner: 'autotester' },
  /** Public-профиль техника B, расшаренный технику A, в папке Cal ID вкладки PUBLIC. */
  sharedProfile: { name: 'AAT-REAL B rated', owner: 'AAT-ECU Tech B' },
  /** Собственный draft-профиль техника A в папке Cal ID вкладки DRAFT. */
  draftProfile: { name: 'AAT-REAL AA-900675 copy', owner: 'autotester' },
  profileRowTestIdPrefix: 'ecu_profile_id_',
  deleteOption: 'Delete',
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
