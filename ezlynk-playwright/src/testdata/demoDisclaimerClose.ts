const CASE_ID = 'AA-900753-001';

/**
 * Данные кейса AA-900753-001: закрытие дисклеймера demo-профиля кнопкой "Cancel" или крестиком закрывает
 * ECU Editor и возвращает на страницу из параметра возврата ссылки.
 */
export const DEMO_DISCLAIMER_CLOSE = {
  caseId: CASE_ID,
  title: 'Закрытие дисклеймера demo-профиля кнопкой "Cancel" или крестиком закрывает ECU Editor',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Параметр ссылки ECU Editor со страницей возврата (уточнение F.38). */
  returnUrlParam: 'ecuProfileReturnUrl',
  /** Страница без параметра возврата: список "ECU Profiles", вкладка PUBLIC (уточнение F.38). */
  publicListPath: '/wp/ecuProfile/list/public',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    cancel:
      '2.1 ECU Editor закрывается; открывается страница из параметра возврата ссылки, а если его нет — список "ECU Profiles".',
    cross: '4.1 ECU Editor закрывается; открывается та же страница, что и в шаге 2.',
  },
};
