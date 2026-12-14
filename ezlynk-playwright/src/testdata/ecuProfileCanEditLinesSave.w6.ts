import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900404-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900404-001: в "EDIT COMMAND LINES" строки "Line 1" CAN-команды собственной копии ECU-профиля
 * меняются "Arb id", "byte 8" и "Comment", "Save" сохраняет их в блоке "COMMAND LINES".
 */
export const ECU_PROFILE_CAN_EDIT_LINES_SAVE = {
  caseId: CASE_ID,
  title: 'Редактор строк сохраняет Arb id, byte и Comment',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Имя копии профиля с меткой прогона: параллельные воркеры и прогоны не пересекаются. */
  get profileName(): string {
    return createRunName('AA-900404 CAN');
  },
  copyOption: 'Copy',
  profileCreatedTitle: 'PROFILE CREATED',
  removeCommandOption: 'Remove CAN command',
  commandName: 'AA-900404 cmd',
  lineName: 'Line 1',
  arbIdColumn: 'Arb id',
  byte1Column: 'byte 1',
  byte8Column: 'byte 8',
  /** Исходные значения строки "Line 1", заданные при создании команды. */
  original: { arbId: '7E0', byte1: '01', byte8: '00' },
  /** Незаданный байт строки ("byte 2"–"byte 7") в коде строки блока "COMMAND LINES". */
  emptyByte: '00',
  /** Новые значения строки "Line 1" из Test Data кейса. */
  edited: { arbId: '7E1', byte8: 'FF', comment: 'AA-900404 edited' },
  step1Title: '1. Add command',
  step2Title: '2. Add command',
  step3Title: '3. Select repeat rate',
  modalTitle: 'EDIT COMMAND LINES',
  initialRepeatRate: 'None',
  /** Задержка app-button между кликами (300 мс) с запасом. */
  buttonClickDelayMs: 400,
  deleteOption: 'Delete',
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12_000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Сколько раз открывать папку заново, если порция списка оборвалась. */
  folderOpenAttempts: 2,
  /** Сколько ждать загрузки страницы и ответа на действие в UI. */
  appLoadTimeoutMs: 120_000,
  /** Бюджет теста: вход, ленивый список, копия, визард и Cleanup на загруженном стенде. */
  testTimeoutMs: 360_000,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /**
     * Путь вкладки INFO профиля.
     * @param folder Вкладка раздела ECU Profiles.
     * @param id Идентификатор профиля.
     * @returns Путь страницы.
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
    arbIdShown: '1.1 Поле "Arb id" отображает новое значение.',
    byte8Shown: '2.1 Поле "byte 8" отображает новое значение.',
    commentShown: '3.1 Поле "Comment" отображает новый комментарий.',
    linesSaved:
      '4.1 В блоке "COMMAND LINES" для "Line 1" отображаются сохранённые значения "Arb id", "byte 8" и "Comment".',
  },
};
