import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900464-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900464-001: создание папки в корне Cal ID и во вложенной подпапке. */
export const PROFILE_FOLDER_CREATION = {
  caseId: CASE_ID,
  title: 'Папка создаётся в корне и во вложенной подпапке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя подпапки "AA-900464 parent" (корень, Preconditions; вложенная, шаг 8). */
  get parentFolderName(): string {
    return createRunName('AA-900464 parent');
  },
  /** Имя папки "AA-900464 unique" (корень, шаг 3). */
  get uniqueFolderName(): string {
    return createRunName('AA-900464 unique');
  },
  createFolderOption: 'Create folder',
  deleteOption: 'Delete',
  modalTitle: /^\s*create folder\s*$/i,
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  folderNamePlaceholder: 'Folder name',
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  listTimeoutMs: 60000,
  /** Префикс test-id строки папки в таблице; за ним — id папки. */
  folderRowIdPrefix: 'ecu_folder_id_',
  /** Путь подпапки Cal ID после её открытия. */
  subfolderRoute: /\/folder\/\d+(\?|$)/,
  /** Прокрутка колёсиком над последней строкой таблицы, чтобы приложение догрузило следующую порцию. */
  lazyWheelPx: 2000,
  /** Сколько порций таблицы догружать прокруткой в поисках своей строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать таблицу, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    rootDropdown: '1.1 Открывается дропдаун с опцией "Create folder".',
    rootModal:
      '2.1 Открывается модальное окно "Create folder" с полем "Folder name" и кнопкой "Create".',
    rootModalClosed: '4.1 Модальное окно "Create folder" закрывается.',
    /** Решение заказчика 07.12.2026: таблица сортируется по имени, папка встаёт на своё место после "parent". */
    uniqueOnTop: '4.2 Папка "AA-900464 unique" появляется вверху таблицы корневой папки Cal ID.',
    subfolderDropdown: '6.1 Открывается дропдаун с опцией "Create folder".',
    subfolderModal:
      '7.1 Открывается модальное окно "Create folder" с полем "Folder name" и кнопкой "Create".',
    subfolderModalClosed: '9.1 Модальное окно "Create folder" закрывается.',
    nestedCreated:
      '9.2 В таблице подпапки "AA-900464 parent" появляется вложенная папка "AA-900464 parent", несмотря на папку с таким именем на другом уровне вложенности.',
  },
};
