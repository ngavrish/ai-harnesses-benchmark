const CASE_ID = 'AA-900911-001';

/** Данные кейса AA-900911-001: возврат "Back" из "4. ADD NOTES" и замена VIN в визарде "Add lynk". */
export const AUTO_LYNK_BACK_EDIT_VIN = {
  caseId: CASE_ID,
  title: 'До совершения покупки в визарде можно вернуться на предыдущие экраны и изменить данные',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** VIN 1 вводится при первом проходе визарда. */
  firstVin: '1FT7W2BT1GEC90911',
  /** VIN 2 заменяет VIN 1 после возврата на шаг 3. */
  secondVin: '1FT7W2BT3GEC90912',
  plan: 'Receive Only',
  /** Заголовок окна выбора элементов визарда. */
  itemStepTitle: /^\s*3\.\s*What would you like to add\?\s*$/i,
  /** Заголовок окна заметок визарда. */
  notesStepTitle: /^\s*4\.\s*Add notes\s*$/i,
  /** HTTP-запрос покупки VIN; в кейсе он не должен отправляться. */
  purchaseRequest: { method: 'POST', pathname: '/api/AutoSharing/Vin' },
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    returnedBack:
      '3.1 На предыдущие экраны можно вернуться: "Back" открывает окно "3. WHAT WOULD YOU LIKE TO ADD?" с введённым VIN 1FT7W2BT1GEC90911.',
    dataEdited: '3.1 На предыдущие экраны можно вернуться, данные редактируются.',
  },
};
