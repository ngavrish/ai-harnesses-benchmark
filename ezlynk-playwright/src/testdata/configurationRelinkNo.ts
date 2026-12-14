const CASE_ID = 'AA-901188-001';

/** Данные кейса AA-901188-001: выбор "No" в поле подтверждения релинка убирает это поле. */
export const CONFIGURATION_RELINK_NO = {
  caseId: CASE_ID,
  title: 'Выбор "No" в поле подтверждения релинка убирает поле для соответствующего Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID другой конфигурации ("AAT-ADM Config B renamed"); "No" его не перепривязывает. */
  calId: 'F_SHELBY_1114_5LA',
  sourceConfiguration: 'AAT-ADM Config B renamed',
  answer: 'No',
  testTimeoutMs: 300000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmationHidden: '1.1 Поле подтверждения для Cal ID F_SHELBY_1114_5LA исчезает.',
  },
};
