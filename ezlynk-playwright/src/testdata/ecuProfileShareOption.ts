const CASE_ID = 'AA-900306-001';

/**
 * Данные кейса AA-900306-001: опция "Share with technician" в меню 3dot есть только у собственного
 * public ECU-профиля.
 */
export const ECU_PROFILE_SHARE_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Share with technician" доступна владельцу public ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Собственный public-профиль техника A в папке Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC. */
  publicProfile: { name: 'AAT-REAL ECMTCM public', owner: 'autotester' },
  shareOption: 'Share with technician',
  /** Последний пункт меню 3dot любого профиля: когда он показан, дропдаун дорисован. */
  lastMenuItem: 'Delete',
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
  },
};
