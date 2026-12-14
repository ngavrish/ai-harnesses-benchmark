import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901327-001';

/** Данные кейса AA-901327-001: удаление тестовой версии ОС с подтверждением. */
export const OS_VERSION_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление версии ОС требует подтверждения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * "Private comments" тестовой версии ОС с меткой прогона: по ней Cleanup удаляет только версию,
   * созданную этим прогоном.
   */
  versionComment: createRunName('AA-901327 OS version'),
  /** Окно подтверждения удаления версии ОС (заголовок в DOM; заглавными его делает CSS). */
  deleteModal: {
    title: 'Confirm deleting',
    message: 'Are you sure you would like to delete this version? This cannot be undone.',
  },
  /** Сколько ждать окно подтверждения или новый запрос DELETE после одного клика. */
  clickTimeoutMs: 5000,
  /** Общий предел повторов клика, ответа DELETE и исчезновения строки. */
  requestTimeoutMs: 60000,
  /** Тайм-аут теста: вход, мастер "Add update", шаги кейса и Cleanup. */
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmation:
      '2.1 Появляется окно подтверждения; до подтверждения тестовая версия остаётся в списке.',
  },
};
