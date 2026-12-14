const CASE_ID = 'AA-900278-001';

/** Данные кейса AA-900278-001: столбец "Owner" показывает владельца и "Uses left" расшаренного профиля. */
export const ECU_PROFILE_OWNER_COLUMN = {
  caseId: CASE_ID,
  title: 'Столбец "Owner" показывает владельца и "Uses left" для расшаренного профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Подпись столбца владельца в заголовке таблицы. */
  ownerColumn: 'Owner',
  /** Собственный профиль техника A. */
  ownProfileName: 'AAT-REAL ECMTCM 1',
  /** Компания техника A. */
  ownCompany: 'autotester',
  /** Профиль, который техник B расшарил технику A. */
  sharedProfileName: 'AAT-REAL B rated',
  /** Компания техника B. */
  sharedCompany: 'AAT-ECU Tech B',
  usesLeft: 'Uses left: 2',
  /** Загрузка списка на стенде бывает дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ownOwner:
      '1.1 В столбце "Owner" отображается название компании текущего техника — "autotester".',
    sharedOwner:
      '2.1 В столбце "Owner" отображается название компании техника-владельца — "AAT-ECU Tech B".',
    usesLeft:
      '2.2 Под названием компании отображается "Uses left" с остатком использований профиля — 2.',
  },
};
