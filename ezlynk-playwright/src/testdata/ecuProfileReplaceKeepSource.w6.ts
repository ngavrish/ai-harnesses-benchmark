import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900535-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (repeat-each); задаётся фикстурой перед подготовкой. */
const runLabel = { repeat: 0 };

/**
 * Данные кейса AA-900535-001: замена public-профиля новым профилем при выключенном
 * "Remove old profile after replacement" — исходный профиль остаётся в своей подпапке.
 */
export const ECU_PROFILE_REPLACE_KEEP_SOURCE = {
  caseId: CASE_ID,
  title: 'При выключенном "Remove old profile after replacement" исходный профиль сохраняется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Общий профиль стенда: только шаблон для Copy, сам не меняется. */
  templateProfileName: 'AAT-REAL pub 3',
  subfolderName: 'AAT-REAL Folder with content',
  subfolderParentName: 'AAT-REAL Target folder',
  /** Имя собственной копии "AAT-REAL pub 3" с меткой прогона и номером повтора. */
  get sourceName(): string {
    return createRunName(`AA-900535 source r${runLabel.repeat}`);
  },
  options: {
    copy: 'Copy',
    publish: 'Publish',
    replace: 'Replace profile',
  },
  infoTab: /^\s*info\s*$/i,
  stepTitles: {
    publishFolder: /^\s*1\. Select folder to publish\s*$/i,
    publishConfirm: /^\s*2\. Confirm publishing\s*$/i,
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    configuration: /^\s*3\. Select configuration\s*$/i,
    adjust: /^\s*4\. Adjust profile info\s*$/i,
    releaseNotes: /^\s*5\. Add release notes\s*$/i,
    confirm: /^\s*6\. Confirm replacement\s*$/i,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /**
     * Формирует путь страницы Public-подпапки Cal ID.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы стенда.
     */
    buildPublicFolder: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
  },
  /** Пути запросов, которые отправляет само приложение (ответы ждутся, запросы тест не шлёт). */
  api: {
    /** Порция списка PUBLIC, которую приложение запрашивает при открытии подпапки. */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    copyProfile: '/api/ECUProfile/Drafts',
  },
  /** Сортировка папки по имени по убыванию. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  /** Сколько раз открывать подпапку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  apiTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    replacedModal: '1.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '2.1 Модальное окно закрывается.',
    bothProfiles:
      '3.1 Исходный профиль "AAT-REAL pub 3" и новый созданный профиль одновременно отображаются в подпапке "AAT-REAL Folder with content".',
  },
};
