const CASE_ID = 'AA-900335-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900335-001: INFO расшаренного профиля показывает "Owner" между "Cal ID" и "Source". */
export const ECU_PROFILE_SHARED_OWNER = {
  caseId: CASE_ID,
  title: 'Расшаренный профиль показывает поле "Owner" между "Cal ID" и "Source"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Профиль, который техник B расшарил технику A. */
  profileName: 'AAT-REAL B rated',
  /** Подписи полей INFO в ожидаемом порядке по кейсу. */
  keys: {
    calId: 'Cal ID',
    owner: 'Owner',
    source: 'Source',
    /** Последнее поле группы — признак полной отрисовки. */
    rate: 'Rate',
  },
  /** Компания техника B, расшарившего профиль. */
  ownerName: 'AAT-ECU Tech B',
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    listQuery: '?sortBy=name&sortDir=asc&skip=0&take=100&owner=3&source=3',
  },
  /** Загрузка INFO на стенде бывает дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    order: '1.1 Между полями "Cal ID" и "Source" отображается поле "Owner".',
    owner:
      '1.2 Поле "Owner" содержит название компании техника, расшарившего профиль, — "AAT-ECU Tech B".',
  },
};
