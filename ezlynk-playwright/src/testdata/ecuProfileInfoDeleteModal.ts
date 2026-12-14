const CASE_ID = 'AA-900540-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900540-001: "Delete" меню 3dot вкладки "INFO" открывает подтверждение удаления ECU-профиля. */
export const ECU_PROFILE_INFO_DELETE_MODAL = {
  caseId: CASE_ID,
  title: '"Delete" открывает подтверждение удаления любого ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Public-профиль техника A в корне Cal ID вкладки PUBLIC; удаление не подтверждается. */
  profileName: 'AAT-REAL pub 5',
  deleteOption: 'Delete',
  modalTitle: 'DELETE 1 ITEM',
  deleteButton: 'Delete',
  cancelButton: 'Cancel',
  routes: { publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}` },
  /** Полный список PUBLIC корня Cal ID: UI грузит его порциями по 15 записей. */
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&skip=0&take=500&owner=3&source=3`,
  },
  loadTimeoutMs: 60000,
  /** Вход и вкладка "INFO" на стенде бывают дольше минуты. */
  testTimeoutMs: 240000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Delete".',
  },
};
