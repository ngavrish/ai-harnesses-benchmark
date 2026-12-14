import { createRunName } from './runData.js';

const CASE_ID = 'AA-900380-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Имена CAN-команд кейса в прямом алфавитном порядке (без метки прогона). */
const COMMAND_BASE_NAMES = ['Alpha Command', 'Middle Command', 'Zulu Command'];

/**
 * Данные кейса AA-900380-001: заголовок "Command Name" вкладки "CAN COMMANDS (3)" собственной копии ECU-профиля
 * сортирует три CAN-команды в прямом, а повторным нажатием — в обратном алфавитном порядке.
 */
export const ECU_PROFILE_CAN_COMMAND_NAME_SORT = {
  caseId: CASE_ID,
  title: 'Столбец "Command Name" сортирует CAN-команды в обоих направлениях',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя копии профиля с меткой прогона: параллельные воркеры и прогоны не пересекаются. */
  get profileName(): string {
    return createRunName('AA-900380 CAN');
  },
  /**
   * Имена CAN-команд с меткой прогона в прямом алфавитном порядке; общий суффикс порядок не меняет.
   * @returns Имена "Alpha Command", "Middle Command", "Zulu Command" с меткой прогона.
   */
  get commandNames(): string[] {
    return COMMAND_BASE_NAMES.map((name) => createRunName(name));
  },
  commandDescription: '',
  arbIdColumn: 'Arb id',
  byte1Column: 'byte 1',
  line: { arbId: '7E0', byte1: '01' },
  step1Title: '1. Add command',
  step2Title: '2. Add command',
  step3Title: '3. Select repeat rate',
  repeatRate: 'None',
  commandNameHeader: 'Command Name',
  removeCommandOption: 'Remove CAN command',
  /** Ожидание отрисовки нового порядка строк после клика по заголовку. */
  orderTimeoutMs: 15_000,
  /** Бюджет теста: вход, ленивый список, копия, три команды и Cleanup на загруженном стенде. */
  testTimeoutMs: 480_000,
  routes: {
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    canCommands: '/api/ECUProfileCANCommands/',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ascending:
      '1.1 Команды расположены в прямом алфавитном порядке: "Alpha Command", "Middle Command", "Zulu Command".',
    descending:
      '2.1 Команды расположены в обратном алфавитном порядке: "Zulu Command", "Middle Command", "Alpha Command".',
  },
};
