const CASE_ID = 'AA-900908-001';

/** Данные кейса AA-900908-001: шаг "4. AUTO SHARE PROFILES" визарда "Add lynk" по плану. */
export const AUTO_LYNK_AUTO_SHARE_STEP = {
  caseId: CASE_ID,
  title:
    'Окно "4. AUTO SHARE PROFILES" доступно для плана "Send & Receive" и отсутствует для "Receive Only"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** VIN кейса; отсутствует в QUEUE техника A, покупка не подтверждается. */
  vin: '1FT7W2BT9BEA00908',
  sendReceivePlan: 'Send & Receive',
  receiveOnlyPlan: 'Receive Only',
  queueItemType: /^\s*VIN\s*$/,
  vehicleTypeTitle: /^\s*1\.\s*Select vehicle type\s*$/i,
  capabilitiesTitle: /^\s*2\.\s*Choose auto lynk capabilities\s*$/i,
  queueItemTitle: /^\s*3\.\s*What would you like to add\?\s*$/i,
  autoShareTitle: /^\s*4\.\s*Auto share profiles\s*$/i,
  /** Варианты окна автошары (верхний регистр задаёт CSS). */
  autoShareOptions: {
    turnOff: /^\s*Turn off auto share\s*$/i,
    turnOn: /^\s*Turn on for following ecu profiles rates\s*$/i,
  },
  notesTitle: /^\s*4\.\s*Add notes\s*$/i,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    autoShareShown:
      '1.1 Окно "4. AUTO SHARE PROFILES" доступно ("TURN OFF AUTO SHARE" / "TURN ON FOR FOLLOWING ECU PROFILES RATES").',
    autoShareAbsent:
      '2.1 Для плана "Receive Only" этого окна нет: после ввода VIN идёт "4. ADD NOTES".',
  },
};
