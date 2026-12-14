import { createRunName } from './runData.js';

const CASE_ID = 'AA-900307-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900307-001: опция "Open in Editor" в меню 3dot есть только у редактируемого ECU-профиля. */
export const ECU_PROFILE_OPEN_IN_EDITOR_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Open in Editor" доступна только редактируемому ECU-профилю',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя OEM-профиля "AA-900307 OEM" с меткой прогона, чтобы параллельные прогоны не пересекались. */
  get oemProfileName(): string {
    return createRunName('AA-900307 OEM');
  },
  /** Общий редактируемый профиль стенда: только читается. */
  editableProfileName: 'AAT-REAL ECMTCM 1',
  oemYes: /^\s*Yes\s*$/,
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    details: /^\s*\d\. Add details\s*$/i,
    createAs: /^\s*\d\. Create as\s*$/i,
  },
  options: {
    openInEditor: /^\s*Open in Editor\s*$/,
    /** Последний пункт меню 3dot обоих профилей: по нему видно, что дропдаун дорисован. */
    delete: /^\s*Delete\s*$/,
  },
  routes: {
    /** Вкладка "BINARIES & CONFIGURATIONS" профиля в корне PUBLIC папки Cal ID. */
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    createProfile: '/api/ECUProfile',
    /** Полные списки корней Cal ID: таблица и её первый запрос отдают только первые 15 строк. */
    folderLists: {
      public: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
      draft: `/api/ECUProfile/list/draft/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
    },
  },
  /** Проверка файла, создание и удаление профиля на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  /** Сколько ждать подгрузки следующей порции строк таблицы после прокрутки. */
  rowPortionTimeoutMs: 5000,
  rowScrollTimeoutMs: 90000,
  loadTimeoutMs: 60000,
  testTimeoutMs: 900000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
  },
};
