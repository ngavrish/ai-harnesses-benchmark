const CASE_ID = 'AA-900905-001';

/** Данные кейса AA-900905-001: несколько VIN через запятую в визарде "Add lynk". */
export const AUTO_LYNK_MULTIPLE_VIN = {
  caseId: CASE_ID,
  title: 'Несколько VIN, введённых через запятую, добавляются как отдельные элементы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** VIN 1 и VIN 2 кейса; оба отсутствуют в QUEUE техника A до и после теста. */
  firstVin: '1FT7W2BT0BEA90501',
  secondVin: '1FT7W2BT2BEA90502',
  /**
   * Возвращает VIN 1 и VIN 2 кейса одним списком.
   * @returns Список VIN кейса.
   */
  get vins(): string[] {
    return [this.firstVin, this.secondVin];
  },
  /** Разделитель VIN в поле ввода. */
  vinSeparator: ',',
  plan: 'Receive Only',
  queueItemType: /^\s*VIN\s*$/,
  vehicleTypeTitle: /^\s*1\.\s*Select vehicle type\s*$/i,
  queueItemTitle: /^\s*3\.\s*What would you like to add\?\s*$/i,
  notesTitle: /^\s*4\.\s*Add notes\s*$/i,
  numberOfVinsTitle: 'Number of VINs',
  /** Значение "Number of VINs" для двух введённых VIN. */
  numberOfVinsValue: /^\s*×\s*2\s*$/,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardOpened: '1.1 Открывается визард "Add lynk" на шаге "1. SELECT VEHICLE TYPE".',
    numberOfVins:
      '8.1 Дополнительные VIN добавляются через запятую; в окне подтверждения "Number of VINs" равно числу введённых VIN — 2.',
  },
};
