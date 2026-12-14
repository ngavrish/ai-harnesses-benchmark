import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900438-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900438-001: draft-профиль через "Add ECU Profile" из таблицы DRAFT создаётся в корне DRAFT. */
export const ECU_PROFILE_DRAFT_CAL_ID_TABLE = {
  caseId: CASE_ID,
  title: 'Draft-профиль через "Add ECU Profile" из таблицы DRAFT создаётся в корне DRAFT',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900438 profile" с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900438 profile');
  },
  draftTab: /^\s*draft\b/i,
  infoTab: /^\s*info\s*$/i,
  draftRootBreadcrumb: /^\s*Draft ECU Profiles\s*$/,
  stepTitles: {
    review: '1. Review applicable vehicles',
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    configuration: '4. Select configuration',
    details: '5. Add details',
    createAs: '6. Create as',
  },
  routes: {
    draftTable: '/wp/ecuProfile/list/draft',
  },
  api: {
    draftTable: '/api/ECUProfile/list/draft',
    createProfile: '/api/ECUProfile',
  },
  /** Перезагрузка списка, передача файлов и удаление на стенде бывают дольше минуты. */
  listTimeoutMs: 90000,
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 900000,
  /**
   * Сколько порций по 15 строк догружать в корне DRAFT: при сортировке по имени по убыванию перед
   * "AA-900438 …" стоят папки и записи других кейсов (в прогоне не хватило 10 порций, ~236 строк).
   */
  draftRootMaxPortions: 40,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    reviewStep:
      '1.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу и недоступны для редактирования.',
    rootValues:
      '1.2 Значения полей соответствуют Cal ID корневой папки, в рамках которой создаётся профиль.',
    nameStep: '2.1 Открывается шаг "2. Enter ecu profile name".',
    infoOpened: '14.1 В текущей вкладке открыта "INFO" созданного профиля.',
    inDraftRoot:
      '14.2 Профиль отображается в корневой папке выбранного Cal ID на вкладке "DRAFT (M)".',
  },
};
