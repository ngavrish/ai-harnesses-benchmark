const CASE_ID = 'AA-900904-001';

/** Данные кейса AA-900904-001: один VIN в визарде "Add lynk" доходит до окна "5. CONFIRMATION". */
export const AUTO_LYNK_SINGLE_VIN_CONFIRMATION = {
  caseId: CASE_ID,
  title: 'Добавление одного VIN открывает окно подтверждения с итоговой ценой',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  vin: '1FT7W2BT1BEA00904',
  plan: 'Receive Only',
  /** Заголовок первого шага визарда "Add lynk". */
  vehicleTypeTitle: /^\s*1\.\s*Select vehicle type\s*$/i,
  /** Заголовок окна подтверждения (оплаты, уточнение F.52). */
  confirmationTitle: /^\s*5\.\s*Confirmation\s*$/i,
  /** HTTP-запрос покупки VIN; в кейсе он не должен отправляться. */
  purchaseRequest: { method: 'POST', pathname: '/api/AutoSharing/Vin' },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardOpened: '1.1 Открывается визард "Add lynk" на шаге "1. SELECT VEHICLE TYPE".',
    confirmationShown:
      '8.1 Открывается окно подтверждения ("CONFIRMATION") с ценой в токенах для VIN 1FT7W2BT1BEA00904 ("Tokens for 1 lynk", "Number of VINs", "Total").',
    notPurchased: '8.2 Покупка не совершается.',
  },
};
