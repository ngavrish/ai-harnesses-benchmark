import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900370-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900370-001: вкладка "CAN COMMANDS (Y)" открывает таблицу CAN-команд профиля. */
export const ECU_PROFILE_CAN_COMMANDS_TABLE = {
  caseId: CASE_ID,
  title: 'Вкладка "CAN COMMANDS (Y)" открывает таблицу CAN-команд ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Префикс test-id строки профиля в списке папки: за ним идёт id профиля. */
  profileRowTestIdPrefix: 'ecu_profile_id_',
  /** Имя собственной копии кейса с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900370 CAN r${runLabel.repeat}`);
  },
  copyOption: 'Copy',
  publishOption: 'Publish',
  removeCommandOption: 'Remove CAN command',
  profileCreatedTitle: 'PROFILE CREATED',
  requestNotCompletedTitle: 'REQUEST NOT COMPLETED',
  /** Сколько раз открывать DRAFT в поисках копии, если шлюз оборвал запрос копирования. */
  copyLookupAttempts: 3,
  publishStep1Title: /^\s*1\. Select folder to publish\s*$/i,
  publishStep2Title: /^\s*2\. Confirm publishing\s*$/i,
  addStep1Title: '1. Add command',
  addStep2Title: '2. Add command',
  addStep3Title: '3. Select repeat rate',
  commands: [
    { name: 'AA-900370 cmd 1', description: 'AA-900370 description 1' },
    { name: 'AA-900370 cmd 2', description: 'AA-900370 description 2' },
  ],
  line: { arbIdColumn: 'Arb id', arbId: '7E0', byte1Column: 'byte 1', byte1: '01' },
  columns: ['command name', 'description'],
  canTabText: /^\s*can commands \((\d+)\)\s*$/i,
  caseCanTabText: /^\s*can commands \(2\)\s*$/i,
  infoTabText: /^\s*info\s*$/i,
  deleteOption: 'Delete',
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    root: '/api/',
    copyProfile: '/api/ECUProfile/Drafts',
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    canCommands: '/api/ECUProfileCANCommands/',
    /** Удаление профилей и папок (Cleanup копий кейсов CAN-команд). */
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Копирование, публикация и удаление на стенде бывают дольше тайм-аута метода. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    tabOpened: '1.1 Открывается вкладка "CAN COMMANDS (2)" выбранного ECU-профиля.',
    table:
      '1.2 На вкладке отображается таблица из двух CAN-команд со столбцами "Command Name" и "Description".',
    counter: '1.3 Число 2 в названии вкладки равно количеству строк CAN-команд в таблице.',
  },
};
