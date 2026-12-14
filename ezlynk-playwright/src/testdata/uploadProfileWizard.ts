const CASE_ID = 'AA-900265-001';

/** Данные кейса AA-900265-001: "Upload ECU Profile" пустой страницы ECU Editor. */
export const UPLOAD_PROFILE_WIZARD = {
  caseId: CASE_ID,
  title: '"Upload ECU Profile" открывает визард с ручным выбором машины и Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  uploadOption: 'Upload ECU Profile',
  /** Заголовок шага 1 в DOM; заглавные буквы рисует CSS. */
  stepTitle: '1. Choose applicable vehicles',
  /**
   * Поля машины шага 1 в порядке появления (подписи стенда: поле года — "Year") и значения машины
   * Cal ID F_SUPERDUTY_1112_67LCA (Ford Super Duty 2011–2012, 6.7L).
   */
  vehicle: [
    { field: 'Make', value: 'Ford' },
    { field: 'Year', value: '2012' },
    { field: 'Model', value: 'Super Duty® F-250/F-550 Cab & Chassis' },
    { field: 'Engine', value: 'Power Stroke® 6.7L Diesel' },
    { field: 'Transmission', value: 'Automatic' },
  ] as const,
  calIdField: 'Cal ID',
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardStep:
      '1.1 Открывается визард создания ECU-профиля на шаге "1. Choose applicable vehicles".',
    vehicleFields:
      '1.2 Поля "Make", "Years", "Model", "Engine", "Transmission" и "Cal ID" доступны для ручного заполнения.',
  },
};
