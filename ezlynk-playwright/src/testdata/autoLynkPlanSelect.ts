const CASE_ID = 'AA-900898-001';

/** Данные кейса AA-900898-001: информация о планах и цена в визарде "Add lynk", план без предвыбора. */
export const AUTO_LYNK_PLAN_SELECT = {
  caseId: CASE_ID,
  title:
    'В визарде "Add lynk" отображаются информация о плане и цена; план выбирается кнопкой "Select" без предвыбора',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Заголовки шагов визарда; верхний регистр на экране задаёт CSS. */
  vehicleTypeTitle: /^\s*1\.\s*Select vehicle type\s*$/i,
  capabilitiesTitle: /^\s*2\.\s*Choose auto lynk capabilities\s*$/i,
  selectButton: 'Select',
  nextButton: 'Next',
  /** Признак выбранного элемента (CSS-класс), которого на шаге 2 быть не должно. */
  selectedMarker: '[class*="selected"], [class*="active"]',
  /** Подписи строк таблицы планов: возможности и цена. */
  capabilityRows: [
    'Receive data from OBD-II port',
    'Send data to OBD-II port',
    'Add ECU profiles',
    'View datalogs',
    'Lynk duration',
  ],
  priceRow: 'Tokens for 1 lynk',
  /** Значение ячейки возможности: значок "доступно", прочерк "недоступно" или длительность. */
  capabilityValue:
    '.lynk-cell__available-value, .lynk-cell__unavailable-value, .lynk-cell__duration',
  /** Цена плана в токенах — целое число. */
  tokenAmount: /^\s*\d+\s*$/,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardOpened: '1.1 Открывается визард "Add lynk" на шаге "1. SELECT VEHICLE TYPE".',
    noPlanPreselected:
      '3.1 Открывается окно "2. CHOOSE AUTO LYNK CAPABILITIES"; ни один план не выбран по умолчанию, у каждого плана своя кнопка "Select".',
    planInformation:
      '4.1 Для каждого плана отображаются информация о возможностях и цена в токенах ("Tokens for 1 lynk").',
  },
};
