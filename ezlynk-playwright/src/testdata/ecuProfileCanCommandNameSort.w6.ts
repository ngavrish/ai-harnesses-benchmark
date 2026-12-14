import { createRunName } from './runData.w5.js';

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
  sourceProfileName: 'AAT-REAL ECMTCM public',
  copyOption: 'Copy',
  profileCreatedTitle: 'PROFILE CREATED',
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
  lineNumber: 'Line 1',
  arbIdColumn: 'Arb id',
  byte1Column: 'byte 1',
  line: { arbId: '7E0', byte1: '01' },
  step1Title: '1. Add command',
  step2Title: '2. Add command',
  step3Title: '3. Select repeat rate',
  repeatRate: 'None',
  commandNameHeader: 'Command Name',
  removeCommandOption: 'Remove CAN command',
  deleteOption: 'Delete',
  /** Задержка app-button после предыдущего клика: раньше кнопка клик теряет. */
  buttonClickDelayMs: 400,
  /** Ожидание отрисовки нового порядка строк после клика по заголовку. */
  orderTimeoutMs: 15_000,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12_000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Сколько раз открывать папку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  /** Ожидание загрузки страницы и ответов, которые приложение запрашивает при действиях в UI. */
  appLoadTimeoutMs: 120_000,
  /** Бюджет теста: вход, ленивый список, копия, три команды и Cleanup на загруженном стенде. */
  testTimeoutMs: 480_000,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /**
     * Путь вкладки INFO профиля.
     * @param folder Вкладка раздела ECU Profiles.
     * @param id Идентификатор профиля.
     * @returns Путь внутри веб-приложения.
     */
    buildProfileInfo: (folder: 'public' | 'draft', id: number) =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/info`,
  },
  /** Сортировка папки по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  profileRowIdPattern: /^ecu_profile_id_(\d+)$/,
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    listPattern: /\/api\/ecuprofile\/list\//i,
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
