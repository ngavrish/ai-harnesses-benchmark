import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900479-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900479-001: выключенный чекбокс "Open in editor" завершает копирование
 * ECU-профиля модальным окном "PROFILE CREATED".
 */
export const ECU_PROFILE_COPY_EDITOR_OFF = {
  caseId: CASE_ID,
  title: 'Выключенный чекбокс "Open in editor" завершает копирование окном "PROFILE CREATED"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /**
   * Собственный public-профиль техника A с уникальным именем. Лежит в подпапке с двумя строками:
   * в корне Cal ID больше сотни строк, а таблица догружает их по 15.
   */
  sourceProfileName: 'AAT-REAL pub 3',
  /** PUBLIC-папка корня Cal ID, в которой лежит подпапка исходного профиля. */
  sourceParentFolderName: 'AAT-REAL Target folder',
  /** PUBLIC-подпапка исходного профиля; id читается из test-id её строки в родительской папке. */
  sourceFolderName: 'AAT-REAL Folder with content',
  /** Имя копии с меткой прогона. */
  get copyName(): string {
    return createRunName('AA-900479 copy');
  },
  copyOption: 'Copy',
  deleteOption: 'Delete',
  copyModal: 'app-copy-ecu-profile-modal',
  /** Текст заголовка в DOM — "Create a copy". */
  copyModalTitle: /^\s*Create a copy\s*$/,
  infoModal: 'app-info-modal',
  /** Текст заголовка информационного окна в DOM. */
  createdModalTitle: /^\s*PROFILE CREATED\s*$/,
  deleteModal: 'app-delete-ecu-item-modal',
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  checkedClass: /\bchecked\b/,
  createButton: 'Create',
  okButton: 'OK',
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /**
     * Формирует путь PUBLIC-подпапки Cal ID.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы стенда.
     */
    buildPublicFolder: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
  },
  /** Пути запросов, которые отправляет само приложение (ответы ждутся, запросы тест не шлёт). */
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Запрос порции списка ECU Profiles. */
    listPattern: /\/api\/ecuprofile\/list\//i,
  },
  /** Сортировка папки по имени по убыванию. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько раз открывать папку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  /** Ответы копирования, удаления и загрузки списков на стенде бывают дольше минуты. */
  apiTimeoutMs: 120000,
  deleteTimeoutMs: 240000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Copy".',
    copyModal:
      '2.1 Открывается модальное окно "Create a copy" с включённым чекбоксом "Open in editor".',
    uncheckedFirst: '3.1 Чекбокс "Open in editor" выключен.',
    checkedAgain: '4.1 Чекбокс "Open in editor" включён.',
    uncheckedAgain: '5.1 Чекбокс "Open in editor" снова выключен.',
    created:
      '6.1 Модальное окно "Create a copy" закрывается и открывается модальное окно "PROFILE CREATED".',
    closed: '7.1 Модальное окно "PROFILE CREATED" закрывается.',
  },
};
