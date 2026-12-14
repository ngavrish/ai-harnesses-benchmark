import { createRunName } from './runData.js';

const CASE_ID = 'AA-900433-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900433-001: OEM-профиль из одного ECM-модуля открывается на "INFO" без "Open in Editor". */
export const ECU_PROFILE_SINGLE_OEM = {
  caseId: CASE_ID,
  title: 'OEM-профиль из одного ECM-модуля открывается на INFO без доступа к ECU Editor',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900433 profile" с меткой прогона, чтобы параллельные прогоны не пересекались. */
  get profileName(): string {
    return createRunName('AA-900433 profile');
  },
  stepTitles: {
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    details: '4. Add details',
  },
  oemYes: /^\s*Yes\s*$/,
  info: {
    tab: /^\s*info\s*$/i,
    profileType: 'Profile type',
    proprietaryOem: /^\s*Proprietary\s*\/\s*OEM\s*$/,
    ecmBadge: /^\s*ECM\s*$/,
  },
  options: {
    openInEditor: 'Open in Editor',
    delete: 'Delete',
  },
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  routes: {
    infoPage: new RegExp(`/wp/ecuProfile/list/(public|draft)/${CAL_ID}/profile/(\\d+)/info`),
    folders: {
      public: `/wp/ecuProfile/list/public/${CAL_ID}`,
      draft: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    },
  },
  api: {
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Полные списки корня Cal ID: таблица грузит по 15 строк, профиль кейса может быть дальше. */
    folderLists: {
      public: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
      draft: `/api/ECUProfile/list/draft/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
    },
  },
  /** Скачивание, проверка файла, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    infoOpened:
      '3.1 В текущей вкладке открыта "INFO" созданного профиля; в "Profile type" отображается одна строка "Proprietary / OEM" с плашкой "ECM".',
    noEditorOption: '4.1 В дропдауне отсутствует опция "Open in Editor".',
  },
};
