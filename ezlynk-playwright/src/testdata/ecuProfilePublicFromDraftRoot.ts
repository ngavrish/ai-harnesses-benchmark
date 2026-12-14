import { createRunName } from './runData.js';

const CASE_ID = 'AA-900436-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900436-001: public-профиль из корневой DRAFT-папки создаётся в корне PUBLIC. */
export const ECU_PROFILE_PUBLIC_FROM_DRAFT_ROOT = {
  caseId: CASE_ID,
  title: 'Public-профиль из корневой DRAFT-папки создаётся в корне PUBLIC',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900436 profile" с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900436 profile');
  },
  createProfileOption: 'Create ECU Profile',
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  infoTab: /^\s*info\s*$/i,
  /** Хлебные крошки корня Cal ID на вкладках DRAFT и PUBLIC. */
  breadcrumbs: {
    draft: ['Draft ECU Profiles', CAL_ID],
    public: ['Public ECU Profiles', CAL_ID],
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
    lists: {
      public: `/api/ECUProfile/list/public/${CAL_ID}`,
      draft: `/api/ECUProfile/list/draft/${CAL_ID}`,
    },
    /** Полный список папки: таблица грузит по 15 строк. */
    fullListQuery: 'owner=3&source=3&take=100&skip=0',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Перезагрузка списка, передача файлов и удаление на стенде бывают дольше минуты. */
  listTimeoutMs: 90000,
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  testTimeoutMs: 900000,
  /** Сколько раз догружать таблицу прокруткой в поисках строки профиля. */
  maxScrollLoads: 10,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    reviewStep:
      '2.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу и недоступны для редактирования.',
    rootValues:
      '2.2 Значения полей соответствуют Cal ID корневой папки, в рамках которой создаётся профиль.',
    nameStep: '3.1 Открывается шаг "2. Enter ecu profile name".',
    infoOpened: '15.1 В текущей вкладке открыта "INFO" созданного профиля.',
    inPublicRoot:
      '15.2 Профиль отображается в корневой папке того же Cal ID на вкладке "PUBLIC (N)".',
  },
};
