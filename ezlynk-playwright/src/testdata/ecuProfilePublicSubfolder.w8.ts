import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900441-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900441-001: draft-профиль из PUBLIC подпапки создаётся в корне DRAFT. */
export const ECU_PROFILE_PUBLIC_SUBFOLDER = {
  caseId: CASE_ID,
  title: 'Draft-профиль из PUBLIC подпапки создаётся в корне DRAFT',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900441 profile" с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900441 profile');
  },
  /** Имя папки "AA-900441 public folder" с меткой прогона. */
  get folderName(): string {
    return createRunName('AA-900441 public folder');
  },
  createFolderOption: 'Create folder',
  createProfileOption: 'Create ECU Profile',
  folderNamePlaceholder: 'Folder name',
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  infoTab: /^\s*info\s*$/i,
  draftRootCrumbs: {
    root: /^\s*Draft ECU Profiles\s*$/,
    calId: new RegExp(`^\\s*${CAL_ID}\\s*$`),
  },
  stepTitles: {
    review: '1. Review applicable vehicles',
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    configuration: '4. Select configuration',
    details: '5. Add details',
    createAs: '6. Create as',
  },
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    /** Запрос списка папки PUBLIC, который отправляет само приложение при открытии подпапки. */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    createFolder: '/api/ecuProfileFolder',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Перезагрузка списка, передача файлов и удаление на стенде бывают дольше минуты. */
  listTimeoutMs: 90000,
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  testTimeoutMs: 900000,
  /** Сколько раз открывать корень Cal ID заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  /** Сколько проходов прокрутки по 10 порций делать в корне Cal ID: перед строкой бывают сотни записей. */
  rootScrollPasses: 6,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    reviewStep:
      '2.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу и недоступны для редактирования.',
    rootValues:
      '2.2 Значения полей соответствуют Cal ID корневой папки, в рамках которой создаётся профиль.',
    nameStep: '3.1 Открывается шаг "2. Enter ecu profile name".',
    infoOpened: '15.1 В текущей вкладке открыта "INFO" созданного профиля.',
    inDraftRoot:
      '16.1 Профиль "AA-900441 profile" отображается в таблице корневой папки Cal ID F_SUPERDUTY_1112_67LCA на вкладке "DRAFT (M)".',
    notInPublicFolder:
      '17.1 Профиль "AA-900441 profile" не отображается в таблице папки "AA-900441 public folder".',
  },
};
