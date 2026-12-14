import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900371-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900371-001: вкладка "CAN COMMANDS (0)" профиля без команд показывает плейсхолдер. */
export const ECU_PROFILE_CAN_EMPTY_PLACEHOLDER = {
  caseId: CASE_ID,
  title: 'Профиль без CAN-команд: вкладка "CAN COMMANDS (0)" показывает плейсхолдер вместо таблицы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Имя собственной публичной копии профиля с меткой прогона. */
  profileName: createRunName('AA-900371 CAN'),
  copyOption: 'Copy',
  publishOption: 'Publish',
  deleteOption: 'Delete',
  createButton: 'Create',
  nextButton: 'Next',
  deleteButton: 'Delete',
  profileCreatedTitle: 'PROFILE CREATED',
  /** Заголовки шагов визарда публикации (прописные — из CSS, в DOM другой регистр). */
  selectFolderTitle: /^\s*1\. select folder to publish\s*$/i,
  confirmPublishingTitle: /^\s*2\. confirm publishing\s*$/i,
  infoTabText: /^\s*info\s*$/i,
  emptyCanTabText: /^\s*can commands \(0\)\s*$/i,
  canTabText: /^\s*can commands \((\d+)\)\s*$/i,
  removeCommandOption: 'Remove CAN command',
  placeholderText: /^\s*CAN commands list is empty\s*$/,
  /** Задержка app-button между кликами: более ранний клик стенд молча игнорирует. */
  buttonClickDelayMs: 300,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Сортировка папки по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    publishProfile: '/api/ECUProfile/',
    canCommands: '/api/ECUProfileCANCommands/',
    deleteItems: '/api/ecuProfileItems/delete',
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
  /** Копирование, публикация и удаление на стенде бывают дольше тайм-аута метода. */
  slowResponseTimeoutMs: 180000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    canTabOpened: '1.1 Открывается вкладка "CAN COMMANDS (0)" выбранного ECU-профиля.',
    placeholderShown:
      '1.2 Таблица CAN-команд не отображается; вместо неё отображается плейсхолдер "CAN commands list is empty".',
  },
};
