const CASE_ID = 'AA-901039-001';

/**
 * Данные кейса AA-901039-001: "Add" в пустой форме "ADD NEW CARD" показывает ошибки во всех полях.
 * Тест ничего не создаёт: окно закрывается без сохранения, карта не привязывается.
 */
export const BILLING_INFO_ADD_CARD_ERRORS = {
  caseId: CASE_ID,
  title: '"Add" в пустой форме "ADD NEW CARD" показывает ошибки во всех полях',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  addButton: 'Add',
  /** Поля формы "ADD NEW CARD" в порядке отображения. */
  fieldLabels: ['Card number', 'Expiration date', "Cardholder's name", 'Security code'],
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    fieldErrors: '1.1 Ошибки отображаются в каждом поле.',
  },
};
