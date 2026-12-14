const CASE_ID = 'AA-900886-001';

/** Данные кейса AA-900886-001: кнопка "Unshare" в записи техника B на вкладке "TECH-TO-TECH SHARING" профиля. */
export const SHARING_TAB_UNSHARE_BUTTON = {
  caseId: CASE_ID,
  title:
    'В записи техника B на вкладке "TECH-TO-TECH SHARING" профиля "AAT-REAL ECMTCM 1" есть кнопка "Unshare"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID профиля кейса. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Id профиля "AAT-REAL ECMTCM 1" техника A. */
  profileId: 38290,
  /** Имя профиля кейса (начало заголовка страницы профиля). */
  profileName: 'AAT-REAL ECMTCM 1',
  /** Имя техника B в записи вкладки. */
  recipientName: 'AAT-ECU Tech B',
  /** Текст активной вкладки шары профиля: профиль расшарен хотя бы одному технику. */
  sharingTab: /^\s*TECH-TO-TECH SHARING \([1-9]\d*\)\s*$/i,
  /** Текст кнопки отмены шары. */
  unshareText: 'Unshare',
  /** Тайм-аут пробного нажатия кнопки (проверка готовности без клика). */
  clickableTimeoutMs: 10000,
  testTimeoutMs: 180000,
};
