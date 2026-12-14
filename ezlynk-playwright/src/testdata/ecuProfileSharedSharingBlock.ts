const CASE_ID = 'AA-900356-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900356-001: блок данных расшаренного профиля на вкладке "TECH-TO-TECH SHARING". */
export const ECU_PROFILE_SHARED_SHARING_BLOCK = {
  caseId: CASE_ID,
  title: 'Вкладка расшаренного профиля показывает владельца, остаток uses и рейт-тег',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Профиль техника B, расшаренный технику A. */
  profileName: 'AAT-REAL B rated',
  /** Подпись вкладки в DOM строчная, заглавной её делает CSS. */
  sharingTabLabel: /tech-to-tech sharing \(0\)/i,
  ownerKey: 'Owner',
  usesLeftKey: 'Uses left',
  ownerCompany: 'AAT-ECU Tech B',
  usesLeft: 2,
  rateTag: 'Rate C',
  requestMoreLink: 'Request more',
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  /** Загрузка страницы профиля на стенде бывает дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 300000,
  /** Пункты 1.1 и 1.2 Expected results; текст 1.3 приходит фикстурой expectedResult из uiExpectedResults.json. */
  expected: {
    blockFields:
      '1.1 Отображаются поля "Owner" и "Uses left", плашка рейт-тега "Rate C" и ссылка "Request more".',
    owner: '1.2 "Owner" содержит название компании техника-владельца — "AAT-ECU Tech B".',
  },
};
