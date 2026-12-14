const CASE_ID = 'AA-900364-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900364-001: рейт-тег чужого профиля на вкладке "TECH-TO-TECH SHARING" нельзя изменить. */
export const ECU_PROFILE_RATE_TAG_NOT_OWNER_SHARING = {
  caseId: CASE_ID,
  title: 'Рейт-тег чужого профиля на вкладке sharing недоступен для изменения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Профиль техника B, расшаренный технику A; данные стенда только читаются. */
  profileName: 'AAT-REAL B rated',
  /** Подпись вкладки в DOM строчная, заглавной её делает CSS. */
  sharingTabLabel: /tech-to-tech sharing \(0\)/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  restrictMessage: 'You cannot change the rate tag because you are not the owner of the profile.',
  /** Загрузка страницы профиля на стенде бывает дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 300000,
  /** Пункт 1.1 Expected results; текст 1.2 приходит фикстурой expectedResult из uiExpectedResults.json. */
  expected: {
    restrictTooltip:
      '1.1 Рядом с рейт-тегом отображается тултип "You cannot change the rate tag because you are not the owner of the profile.".',
  },
};
