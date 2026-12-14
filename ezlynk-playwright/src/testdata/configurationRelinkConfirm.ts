import { createRunName } from './runData.js';

const CASE_ID = 'AA-901190-001';
const SOURCE_CONFIGURATION_ID = 979;

/**
 * Данные кейса AA-901190-001: после "Next" на шаге "2. BASELINE PROCESSING DETAILS" и "Confirm"
 * на шаге "3. CONFIRM UPDATE" перепривязанный Cal ID отображается в разделе "LINKED CAL IDS".
 */
export const CONFIGURATION_RELINK_CONFIRM = {
  caseId: CASE_ID,
  title: 'После подтверждения привязанные Cal ID добавляются в "LINKED CAL IDS" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Своя TCM-конфигурация кейса "AA-901190" с меткой прогона (конфигурации "AA-901190" на стенде нет). */
  get configurationName(): string {
    return createRunName('AA-901190');
  },
  calId: 'F_F150_1820_30LA',
  /** Общая TCM-конфигурация, к которой Cal ID привязан до кейса; Cleanup возвращает привязку к ней. */
  sourceConfiguration: {
    name: 'Ford 2018-2019 3.0L Pickup - Transmission_032323',
    path: `/wp/administration/ecuProfile/configurations/item/${SOURCE_CONFIGURATION_ID}`,
  },
  steps: {
    details: /^\s*2\. Baseline processing details\s*$/i,
    confirm: /^\s*3\. Confirm update\s*$/i,
  },
  api: {
    /** Сохранение привязок кнопкой "Confirm". */
    saveLinks: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/editlinks$/,
  },
  loadTimeoutMs: 90000,
  /** Вход, создание конфигурации, два мастера релинка и удаление на медленном стенде занимают минуты. */
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    linked: '2.1 Привязанные Cal ID отображаются в разделе "LINKED CAL IDS".',
  },
};
