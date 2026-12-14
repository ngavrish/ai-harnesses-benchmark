import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900439-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Добавляет к имени метку прогона, чтобы параллельные варианты не пересекались.
 * @param name Имя из кейса.
 * @returns Имя с меткой прогона.
 */
function formatVariantName(name: string): string {
  return `${name} ${readRunTag()}`;
}

/** Данные кейса AA-900439-001: draft-профиль из DRAFT подпапки создаётся в этой подпапке. */
export const ECU_PROFILE_DRAFT_SUBFOLDER = {
  caseId: CASE_ID,
  title: 'Draft-профиль из DRAFT подпапки создаётся в этой подпапке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900439 profile" с меткой прогона. */
  get profileName(): string {
    return formatVariantName('AA-900439 profile');
  },
  /** Имя подпапки Preconditions (кейс её не называет) с меткой прогона. */
  get folderName(): string {
    return formatVariantName('AA-900439 folder');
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
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    createFolder: '/api/ecuProfileFolder',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Перезагрузка списка, передача файлов и удаление на стенде бывают дольше минуты. */
  listTimeoutMs: 90000,
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    reviewStep:
      '2.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу и недоступны для редактирования.',
    rootValues:
      '2.2 Значения полей соответствуют Cal ID корневой папки, в рамках которой создаётся профиль.',
    nameStep: '3.1 Открывается шаг "2. Enter ecu profile name".',
    infoOpened: '15.1 В текущей вкладке открыта "INFO" созданного профиля.',
    inSubfolder:
      '15.2 Профиль отображается в исходной подпапке корневой папки Cal ID на вкладке "DRAFT (M)".',
  },
};
