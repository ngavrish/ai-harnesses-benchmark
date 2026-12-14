const CASE_ID = 'AA-900923-001';

/** Данные кейса AA-900923-001: новый интервал вкладки "HISTORY" раздела "Auto Lynk" после "Apply". */
export const AUTO_LYNK_HISTORY_RANGE = {
  caseId: CASE_ID,
  title: 'Новый интервал времени в "HISTORY" сохраняется после нажатия "Apply"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  routes: {
    history: '/wp/autosharing/history',
  },
  api: {
    historyList: '/api/AutoSharing/history',
  },
  /** "Start" нового интервала из Test Data: 01.01.2021 (месяц считается с нуля). */
  newRangeStart: { year: 2021, monthIndex: 0, day: 1 },
  /** Интервал Preconditions и Cleanup: дата прогона минус столько дней. */
  defaultRangeDays: 14,
  /** Предел переходов по месяцам календаря (01.2021 — около 71 месяца назад от конца 2026). */
  monthNavigationLimit: 240,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    rangeSaved: '3.1 Новый интервал сохраняется и отображается в поле диапазона дат.',
  },
};
