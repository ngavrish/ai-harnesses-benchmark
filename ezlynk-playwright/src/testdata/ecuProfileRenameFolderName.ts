import { createRunName } from './runData.js';

const CASE_ID = 'AA-900487-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900487-001: профиль переименовывается в имя существующей папки корня Cal ID.
 * Вместо общих "AAT-REAL pub 5" и "AAT-REAL Target folder" кейс работает с их собственными аналогами
 * с меткой прогона: параллельные варианты на одной учётке иначе переименовали бы свои профили
 * в одно и то же имя. Префикс "AA-0487" ставит строки в начало таблицы (сортировка по имени, первые 15 строк).
 */
export const ECU_PROFILE_RENAME_FOLDER_NAME = {
  caseId: CASE_ID,
  title: 'Профиль можно переименовать в имя существующей папки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Общий public-профиль техника A — источник копии; сам не меняется. */
  templateProfileName: 'AAT-REAL pub 5',
  /** Аналог "AAT-REAL pub 5": собственный public-профиль кейса. */
  get profileName(): string {
    return createRunName('AA-0487 pub 5');
  },
  /** Аналог "AAT-REAL Target folder": собственная папка кейса в корне Cal ID. */
  get folderName(): string {
    return createRunName('AA-0487 Target folder');
  },
  createFolderOption: 'Create folder',
  createButton: 'Create',
  deleteOption: 'Delete',
  folderNamePlaceholder: 'Folder name',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  api: {
    /**
     * Формирует путь списка корня Cal ID на вкладке с запасом по числу строк (у таблицы страница 15 строк).
     * @param kind Вкладка раздела "ECU Profiles".
     * @returns Путь запроса со списком профилей и папок.
     */
    buildFullList: (kind: 'public' | 'draft'): string =>
      `/api/ECUProfile/list/${kind}/${CAL_ID}?sortBy=name&sortDir=asc&skip=0&take=500&owner=3&source=3`,
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  apiTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    modal: '2.1 Открывается модальное окно "RENAME PROFILE".',
    nameEntered: '3.1 Поле "Name" содержит имя существующей папки.',
    renamedInTable:
      '4.1 Модальное окно закрывается, а в таблице отображается профиль с именем существующей папки.',
    infoOpened: '5.1 Открывается вкладка "INFO" профиля, на которой отображается то же имя.',
  },
};
