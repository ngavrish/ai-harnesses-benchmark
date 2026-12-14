const CASE_ID = 'AA-900694-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900694-001: рейт-тег с описанием в "ECU PROFILE INFO" своего профиля и только
 * рейт-тег у профиля, расшаренного техником B.
 */
export const ECU_PROFILE_RATE_TAG_INFO = {
  caseId: CASE_ID,
  title:
    'Рейт-тег с описанием отображается для своих профилей, а для профилей, расшаренных техником B, — только рейт-тег',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Список профилей Cal ID на вкладке PUBLIC. */
  calIdListRoute: `/wp/ecuProfile/list/public/${CAL_ID}`,
  /** Собственный профиль техника A: рейт-тег и описание из окна "RATE SETTINGS". */
  ownProfile: {
    name: 'AAT-REAL ECMTCM 1',
    rateTag: 'Unrated',
    rateDescription: 'AAT-REAL Unrated description',
  },
  /** Профиль техника B ("AAT-ECU Tech B"), расшаренный технику A. */
  sharedProfile: { name: 'AAT-REAL B rated', rateTag: 'Rate C' },
  api: {
    /** Список корня Cal ID с параметрами интерфейса; take=1000 — в корне больше 100 профилей. */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=1000&skip=0`,
  },
  menu: { profileInfo: 'Profile info' },
  /** Заголовки модалки и секции (в DOM без CSS-uppercase). */
  modalTitle: /^\s*ECU Profile info\s*$/i,
  rateSectionTitle: /^\s*Profile rate\s*$/i,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    calIdListOpened: '1.1 Открывается список профилей Cal ID.',
    ownTagAndDescription:
      '2.1 Отображаются рейт-тег "Unrated" и описание "AAT-REAL Unrated description".',
    sharedTag: '3.1 Отображается рейт-тег "Rate C"; описание рейт-тега не отображается.',
    // Проверка отсутствия описания в 3.1 — expectedResult фикстуры из uiExpectedResults.json.
  },
};
