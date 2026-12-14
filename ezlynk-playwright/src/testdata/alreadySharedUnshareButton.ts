const CASE_ID = 'AA-900883-001';

/** Данные кейса AA-900883-001: кнопка "Unshare" в записи профиля секции "ALREADY SHARED". */
export const ALREADY_SHARED_UNSHARE_BUTTON = {
  caseId: CASE_ID,
  title:
    'В записи профиля секции "ALREADY SHARED" окна "MY SHARED ECU PROFILES" есть кнопка "Unshare"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID записи техника B, в которой нажимается "[N] profiles". */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Профиль, запись которого ищется в секции "ALREADY SHARED". */
  profileName: 'AAT-REAL ECMTCM 1',
  /** Текст кнопки отмены шаринга профиля. */
  unshareButtonText: 'Unshare',
  expected: '1.1 В записи профиля доступна кнопка "Unshare".',
  loadTimeoutMs: 60000,
  testTimeoutMs: 240000,
};
