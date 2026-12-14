import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900435-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900435-001: public-профиль из PUBLIC подпапки создаётся в этой подпапке. */
export const ECU_PROFILE_PUBLIC_IN_SUBFOLDER = {
  caseId: CASE_ID,
  title: 'Public-профиль из PUBLIC подпапки создаётся в этой подпапке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900435 profile" с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900435 profile');
  },
  /** Имя подпапки Preconditions (кейс её не называет) с меткой прогона. */
  get folderName(): string {
    return createRunName('AA-900435 folder');
  },
  createFolderOption: 'Create folder',
  createProfileOption: 'Create ECU Profile',
  folderNamePlaceholder: 'Folder name',
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  infoTab: /^\s*info\s*$/i,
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
    lists: {
      public: `/api/ECUProfile/list/public/${CAL_ID}`,
      draft: `/api/ECUProfile/list/draft/${CAL_ID}`,
    },
    /** Запрос порции списка ECU Profiles, который отправляет само приложение. */
    listPattern: /\/api\/ecuprofile\/list\//i,
    createFolder: '/api/ecuProfileFolder',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Перезагрузка списка, передача файлов и удаление на стенде бывают дольше минуты. */
  listTimeoutMs: 90000,
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  testTimeoutMs: 900000,
  /** Сортировка папки по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько порций списка (по 15 строк) догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12_000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Сколько раз открывать папку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    reviewStep:
      '2.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу и недоступны для редактирования.',
    rootValues:
      '2.2 Значения полей соответствуют Cal ID корневой папки, в рамках которой создаётся профиль.',
    nameStep: '3.1 Открывается шаг "2. Enter ecu profile name".',
    infoOpened: '15.1 В текущей вкладке открыта "INFO" созданного профиля.',
    inSubfolder:
      '15.2 Профиль отображается в исходной подпапке корневой папки Cal ID на вкладке "PUBLIC (N)".',
  },
};
