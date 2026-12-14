const CASE_ID = 'AA-900336-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900336-001: описание рейт-тега в поле "Rate" видит только владелец профиля. */
export const ECU_PROFILE_RATE_DESCRIPTION = {
  caseId: CASE_ID,
  title: 'Поле "Rate" показывает описание рейт-тега только владельцу профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный профиль техника A с рейт-тегом и описанием. */
  ownProfile: { id: 38298, name: 'AAT-REAL pub 5' },
  /** Профиль техника B, расшаренный технику A, с рейт-тегом. */
  sharedProfile: { id: 38308, name: 'AAT-REAL B rated' },
  rateKey: /^\s*Rate\s*$/,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ownTagAndDescription: '1.1 Отображаются плашка рейт-тега и плашка его описания.',
    sharedTag: '2.1 Отображается плашка рейт-тега.',
    sharedNoDescription: '2.2 Плашка описания рейт-тега не отображается.',
  },
};
