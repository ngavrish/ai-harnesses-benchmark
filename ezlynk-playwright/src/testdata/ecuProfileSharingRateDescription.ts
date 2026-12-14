const CASE_ID = 'AA-900361-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900361-001: рейт-тег на вкладке sharing показывает описание только владельцу. */
export const ECU_PROFILE_SHARING_RATE_DESCRIPTION = {
  caseId: CASE_ID,
  title: 'Рейт-тег на вкладке sharing показывает описание только владельцу',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный профиль техника A с рейт-тегом и описанием. */
  ownProfile: { id: 38298, name: 'AAT-REAL pub 5' },
  /** Профиль техника B, расшаренный технику A, с рейт-тегом и описанием у владельца. */
  sharedProfile: { id: 38308, name: 'AAT-REAL B rated' },
  /** Подпись вкладки sharing: "TECH-TO-TECH SHARING (X)" (верхний регистр задаёт CSS). */
  sharingTabText: /^\s*tech-to-tech sharing \(\d+\)\s*$/i,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ownTagAndDescription: '1.1 Отображаются плашка рейт-тега и плашка его описания.',
    sharedTagOnly: '2.1 Отображается плашка рейт-тега без описания.',
  },
};
