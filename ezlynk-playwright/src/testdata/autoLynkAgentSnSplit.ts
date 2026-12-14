const CASE_ID = 'AA-900901-001';

/** Agent SN кейса; на стенде их нет в QUEUE. */
const AGENT_SNS = ['AA900901SN1', 'AA900901SN2', 'AA900901SN3'];

/** Данные кейса AA-900901-001: несколько Agent SN через запятую в визарде "Add lynk". */
export const AUTO_LYNK_AGENT_SN_SPLIT = {
  caseId: CASE_ID,
  title: 'Несколько Agent SN, введённых через запятую, добавляются как отдельные элементы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Заголовки шагов визарда; верхний регистр на экране задаёт CSS. */
  vehicleTypeTitle: /^\s*1\.\s*Select vehicle type\s*$/i,
  queueItemTitle: /^\s*3\.\s*What would you like to add\?\s*$/i,
  nextButton: 'Next',
  selectButton: 'Select',
  plan: 'Receive Only',
  /** Тип добавляемого элемента на шаге 3 — выбран по умолчанию. */
  queueItemType: /^\s*Agent SN\s*$/,
  agentSns: AGENT_SNS,
  /** Строка, вводимая на шаге 6. */
  agentSnInput: AGENT_SNS.join(','),
  /** Подзаголовок шага 3 с числом добавляемых элементов. */
  addedCountSubtitle: new RegExp(`^\\s*You are going to add ${AGENT_SNS.length} Auto Agents\\s*$`),
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardOpened: '1.1 Открывается визард "Add lynk" на шаге "1. SELECT VEHICLE TYPE".',
    separateItems:
      '6.1 Agent SN "AA900901SN1", "AA900901SN2" и "AA900901SN3", введённые через запятую, добавляются как отдельные элементы.',
  },
};
