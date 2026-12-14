const CASE_ID = 'AA-900297-001';

/** Данные кейса AA-900297-001: ховер по строкам ECU-профиля и папки показывает меню 3dot. */
export const ECU_PROFILE_ROW_MENU = {
  caseId: CASE_ID,
  title: 'Ховер по строкам ECU-профиля и папки показывает меню 3dot с их действиями',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** ECU-профиль в корне папки Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC. */
  profileName: 'AAT-REAL ECMTCM 1',
  /** Вложенная папка; профиль с тем же именем тоже есть, поэтому строки различаются по test-id. */
  folderName: 'AAT-REAL pub 5',
  rowTestIdPrefix: { profile: 'ecu_profile_id_', folder: 'ecu_folder_id_' },
  /** Действия меню 3dot ECU-профиля на стенде, в порядке дропдауна. */
  profileActions: [
    'Open in Editor',
    'Share with technician',
    'Replace profile',
    'Switch configuration',
    'Move',
    'Copy',
    'Rename',
    'Delete',
  ],
  /** Действия меню 3dot папки на стенде, в порядке дропдауна. */
  folderActions: ['Share with technician', 'Move', 'Rename', 'Delete'],
  /** Список папки подгружается порциями по 15 строк при прокрутке. */
  scrollStepPx: 600,
  scrollWaitMs: 5000,
  loadTimeoutMs: 60000,
  /** Прокрутка корня Cal ID до строки: записи параллельных тестов отодвигают её на несколько порций. */
  rowScrollTimeoutMs: 240000,
  /** Вход и загрузка списка папки бывают дольше минуты каждое. */
  testTimeoutMs: 600000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 5.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    profileButton: '1.1 Рядом с ECU-профилем отображается кнопка с иконкой 3dot.',
    profileMenu: '2.1 Открывается дропдаун с доступными для этого профиля действиями.',
    folderButton: '4.1 Рядом с папкой отображается кнопка с иконкой 3dot.',
  },
};
