import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900402-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900402-001: удаление со страницы CAN-команды возвращает к обновлённой таблице. */
export const ECU_PROFILE_CAN_COMMAND_PAGE_REMOVE = {
  caseId: CASE_ID,
  title: 'Удаление со страницы CAN-команды возвращает к обновлённой таблице',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Имя собственной копии профиля с меткой прогона. */
  profileName: createRunName('AA-900402 CAN'),
  /** CAN-команды кейса: первая удаляется в шагах, вторая остаётся. */
  commands: {
    removed: { name: createRunName('AA-900402 cmd 1'), description: 'AA-900402 description' },
    kept: { name: createRunName('AA-900402 cmd 2'), description: '' },
  },
  line: { arbIdColumn: 'Arb id', arbId: '7E0', byte1Column: 'byte 1', byte1: '01' },
  copyOption: 'Copy',
  deleteOption: 'Delete',
  removeCommandOption: 'Remove CAN command',
  profileCreatedTitle: 'PROFILE CREATED',
  step1Title: '1. Add command',
  step2Title: '2. Add command',
  step3Title: '3. Select repeat rate',
  nextButton: 'Next',
  saveButton: 'Save',
  deleteButton: 'Delete',
  /** Заголовок окна подтверждения (в DOM — "Confirm removal", прописные — из CSS). */
  confirmRemovalTitle: /^\s*confirm removal\s*$/i,
  infoTabText: /^\s*info\s*$/i,
  canTabText: /^\s*can commands \((\d+)\)\s*$/i,
  canTabAfterRemoval: /^\s*can commands \(1\)\s*$/i,
  /** Задержка app-button между кликами: более ранний клик стенд молча игнорирует. */
  buttonClickDelayMs: 300,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Сортировка папки по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  rowScrollAttempts: 3,
  /** Сколько ждать новой порции строк после прокрутки. */
  rowPortionTimeoutMs: 12000,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  wheelPx: 2000,
  /** Сколько раз открывать папку заново, если порция оборвалась и строки нет. */
  folderOpenAttempts: 2,
  /** Сколько ждать загрузки страницы профиля при уборке. */
  appLoadTimeoutMs: 120000,
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    canCommands: '/api/ECUProfileCANCommands/',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Копирование и удаление на стенде отвечают до ~1.5 мин. */
  slowResponseTimeoutMs: 180000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdownOpened: '1.1 Открывается дропдаун с опцией "Remove CAN command".',
    confirmOpened: '2.1 Открывается модальное окно "Confirm removal".',
    canTabOpened:
      '3.1 Модальное окно закрывается, и открывается вкладка "CAN COMMANDS (1)" выбранного ECU-профиля.',
    tableUpdated: '3.2 В таблице отсутствует "AA-900402 cmd 1", а "AA-900402 cmd 2" остаётся.',
  },
};
