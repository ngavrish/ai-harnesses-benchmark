import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900549-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (repeat-each); задаёт фикстура перед подготовкой, входит в имена данных. */
const runLabel = { repeat: 0 };

/**
 * Формирует имя сущности кейса с меткой прогона и номером повтора.
 * @param name Имя из кейса, например "AA-900549 Target folder".
 * @returns Имя вида "AA-900549 Target folder r0 <метка прогона>".
 */
function formatCaseName(name: string): string {
  return createRunName(`${name} r${runLabel.repeat}`);
}

/** Данные кейса AA-900549-001: "Move" переносит папку вместе с вложенными папками и профилями. */
export const PROFILE_FOLDER_MOVE_WITH_CONTENT = {
  caseId: CASE_ID,
  title: '"Move" переносит папку вместе с вложенными папками и профилями',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Своя папка "Folder with content" в корне Cal ID (вместо общей "AAT-REAL Folder with content"). */
  get sourceFolderName(): string {
    return formatCaseName('AA-900549 Folder with content');
  },
  /** Своя вложенная папка "Nested folder" в "Folder with content". */
  get nestedFolderName(): string {
    return formatCaseName('AA-900549 Nested folder');
  },
  /** Своя папка назначения "Target folder" в корне Cal ID. */
  get targetFolderName(): string {
    return formatCaseName('AA-900549 Target folder');
  },
  /** Свой профиль "pub 3" в "Folder with content" (копия "AAT-REAL pub 5"). */
  get pub3ProfileName(): string {
    return formatCaseName('AA-900549 pub 3');
  },
  /** Свой профиль "pub 4" в "Nested folder" (копия "AAT-REAL pub 5"). */
  get pub4ProfileName(): string {
    return formatCaseName('AA-900549 pub 4');
  },
  /** Общий публичный профиль-источник копий (только копируется, не меняется). */
  sourceProfileId: 38298,
  moveOption: 'Move',
  copyOption: 'Copy',
  publishOption: 'Publish',
  deleteOption: 'Delete',
  moveModalTitle: /^\s*MOVE 1 ITEM TO\s*$/,
  confirmPublishingTitle: /^\s*2\. Confirm publishing\s*$/i,
  deleteProfileTitle: /^\s*delete 1 item\s*$/i,
  routes: {
    /**
     * Строит маршрут вкладки INFO профиля.
     * @param folder Вкладка Cal ID: public или draft.
     * @param id Id профиля.
     * @returns Маршрут страницы INFO.
     */
    buildProfileInfo: (folder: 'public' | 'draft', id: number): string =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/info`,
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    /**
     * Строит путь публикации профиля.
     * @param id Id draft-профиля.
     * @returns Путь POST /api/ECUProfile/<id>/Publish.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
  },
  /** Копирование и публикация на стенде бывают дольше минуты. */
  slowRequestTimeoutMs: 150_000,
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Move".',
    modal: '2.1 Открывается модальное окно "MOVE 1 ITEM TO" со списком папок назначения.',
    targetSelected: '3.1 Папка "AAT-REAL Target folder" отмечена иконкой галочки.',
    closed: '4.1 Модальное окно закрывается.',
    goneFromRoot:
      '4.2 Папка "AAT-REAL Folder with content" отсутствует в таблице корневой папки Cal ID.',
    inTarget: '5.1 В таблице отображается папка "AAT-REAL Folder with content".',
    sourceContent:
      '6.1 В таблице отображаются вложенная папка "AAT-REAL Nested folder" и профиль "AAT-REAL pub 3".',
    nestedContent: '7.1 В таблице отображается профиль "AAT-REAL pub 4".',
  },
};
