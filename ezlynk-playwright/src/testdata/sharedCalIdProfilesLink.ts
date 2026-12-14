const CASE_ID = 'AA-900844-001';

/** Данные кейса AA-900844-001: ссылка "[N] profiles" записи Cal ID в "SHARED BY ME" и "SHARED WITH ME". */
export const SHARED_CAL_ID_PROFILES_LINK = {
  caseId: CASE_ID,
  title: 'Ссылка "[N] profiles" показывает профили для "SHARED BY ME" и "SHARED WITH ME"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID записи, в которой нажимается "[N] profiles". */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Имя компании техника A ("SHARED BY" в окне техника B). */
  technicianAName: 'autotester',
  /** Имя компании техника B ("SHARED WITH" в окне техника A). */
  technicianBName: 'AAT-ECU Tech B',
  /** Test Data: профили Cal ID F_SUPERDUTY_1112_67LCA, которыми техник A поделился с техником B. */
  sharedProfiles: [
    'AAT-REAL ECMTCM 1',
    'AAT-REAL ECMTCM public',
    'AAT-REAL ECM only',
    'AAT-REAL pub 3',
    'AAT-REAL pub 4',
    'AAT-REAL pub 5',
  ],
  /** Заголовки окон списка профилей (верхний регистр части заголовков задаёт CSS). */
  ownerWindowTitle: 'My shared ECU profiles',
  recipientWindowTitle: 'ECU PROFILES SHARED WITH ME',
  api: {
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    sharedWithMeProfiles: '/api/ecuProfileSharing/withme/ecuProfiles',
  },
  expected: {
    ownerProfiles:
      '1.1 Отображаются расшаренные профили и профили с подходящим Cal ID, доступные для шаринга.',
  },
  loadTimeoutMs: 60000,
  testTimeoutMs: 240000,
};
