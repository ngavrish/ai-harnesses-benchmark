const CASE_ID = 'AA-900457-001';

/**
 * Данные кейса AA-900457-001: "Cancel" в первой вкладке и крестик во второй закрывают окно "DISCLAIMER"
 * demo-профиля и возвращают на страницу из параметра ecuProfileReturnUrl.
 */
export const DEMO_DISCLAIMER_TWO_TABS = {
  caseId: CASE_ID,
  title: '"Cancel" и крестик возвращают со страницы demo-профиля к месту запуска',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Параметр адреса ECU Editor со страницей запуска визарда. */
  returnUrlParam: 'ecuProfileReturnUrl',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    cancel:
      '1.1 Модальное окно "DISCLAIMER" и страница demo ECU-профиля закрываются; первая вкладка открывает страницу из параметра "ecuProfileReturnUrl".',
    cross:
      '2.1 Модальное окно "DISCLAIMER" и страница demo ECU-профиля закрываются; вторая вкладка открывает страницу из параметра "ecuProfileReturnUrl".',
  },
};
