const CASE_ID = 'AA-901009-001';
const PROFILE_NAME = 'AAT-REAL ECMTCM 1';

/** Данные кейса AA-901009-001: запись ECU-профиля в результатах глобального поиска и переход на страницу профиля. */
export const GLOBAL_SEARCH_ECU_PROFILE_RESULT = {
  caseId: CASE_ID,
  title:
    'Запись ECU-профиля в результатах поиска показывает "ECU Profile" и имя профиля со ссылкой на страницу профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Медленный стенд: вход и первая загрузка портала занимают до минуты. */
  testTimeoutMs: 180000,
  /** Общий профиль техника A (Cal ID F_SUPERDUTY_1112_67LCA); тест его только читает. */
  profileName: PROFILE_NAME,
  /** Поисковый запрос из Test Data кейса. */
  query: PROFILE_NAME,
  texts: { resultType: 'ECU Profile', resultColumn: 'Result', detailsColumn: 'Details' },
  /** Адрес страницы ECU-профиля (вкладка INFO). */
  profilePageUrl: /\/wp\/ecuProfile\/list\/[^/]+\/[^/]+\/profile\/\d+\/info$/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    searchRow:
      '1.1 В столбце "Result" указано "ECU Profile"; в столбце "Details" — имя ECU-профиля "AAT-REAL ECMTCM 1".',
    profilePage: '2.1 Открывается страница ECU-профиля "AAT-REAL ECMTCM 1".',
  },
};
