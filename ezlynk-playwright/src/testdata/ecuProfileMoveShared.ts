import { createRunName } from './runData.js';

const CASE_ID = 'AA-900494-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const LIST_QUERY = 'sortBy=name&sortDir=asc&skip=0&take=500&owner=3&source=3';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Данные кейса AA-900494-001: техник A перемещает свой расшаренный технику B public-профиль из корня
 * Cal ID в Public-подпапку; у техника B профиль остаётся в корне Cal ID. Профиль и подпапка — собственные
 * сущности прогона (копия "AAT-REAL pub 5" и папка с меткой прогона); префикс "AA-0494" ставит их строки
 * в начало таблиц (сортировка по имени).
 */
export const ECU_PROFILE_MOVE_SHARED = {
  caseId: CASE_ID,
  title: 'Перемещение профиля владельцем не меняет его расположение у получателя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Расшаренный профиль и Public-подпапка создаются тестом: public-копия "AAT-REAL pub 5" ' +
          'с меткой прогона, шара технику B с INFO профиля, папка с меткой прогона в корне Cal ID.',
      },
    ],
  },
  calId: CAL_ID,
  /** Общий public-профиль техника A — источник копии; сам не меняется. */
  templateProfileName: 'AAT-REAL pub 5',
  /**
   * Имя собственного расшариваемого профиля кейса.
   * @returns "AA-0494 shared <метка прогона>".
   */
  get profileName(): string {
    return createRunName('AA-0494 shared');
  },
  /**
   * Имя собственной Public-подпапки кейса в корне Cal ID.
   * @returns "AA-0494 subfolder <метка прогона>".
   */
  get folderName(): string {
    return createRunName('AA-0494 subfolder');
  },
  /**
   * Email техника-получателя B читается только из окружения.
   * @returns Значение TECH_B_EMAIL.
   */
  get recipientEmail(): string {
    return readRequiredEnv('TECH_B_EMAIL');
  },
  rateTag: 'Unrated',
  addUses: '1',
  moveOption: 'Move',
  moveModalTitle: /^\s*MOVE 1 ITEM TO\s*$/,
  checkedClass: /(^|\s)_checked(\s|$)/,
  selectedClass: /(^|\s)selected(\s|$)/,
  routes: {
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь страницы Public-подпапки Cal ID.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы.
     */
    buildFolder: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
    /**
     * Формирует путь вкладки "INFO" public-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo: (id: number): string => `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/info`,
  },
  api: {
    list: `/api/ECUProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь полного списка папки Cal ID (без пагинации таблицы).
     * @param kind Вкладка раздела "ECU Profiles".
     * @param folderId Идентификатор подпапки; без него — корень Cal ID.
     * @returns Путь запроса.
     */
    buildFullList: (kind: 'public' | 'draft', folderId?: number): string =>
      `/api/ECUProfile/list/${kind}/${CAL_ID}?${LIST_QUERY}${
        folderId === undefined ? '' : `&folderId=${folderId}`
      }`,
    /**
     * Формирует начало пути перемещения профиля в нижнем регистре: POST .../moveToFolder/<id | null>.
     * @param id Идентификатор профиля.
     * @returns Начало пути API.
     */
    buildMoveToFolder: (id: number): string => `/api/ecuprofile/${id}/movetofolder/`,
  },
  /** Ответы копирования, публикации, перемещения и списков бывают дольше минуты. */
  apiTimeoutMs: 120_000,
  /** Таймаут теста: две сессии, копия с публикацией, папка, шара, перемещение и уборка. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Move".',
    modal: '2.1 Открывается модальное окно "MOVE 1 ITEM TO".',
    folderSelected: '3.1 Public-подпапка отмечена иконкой галочки, а кнопка "Move" активна.',
    moved:
      '4.1 Модальное окно закрывается, а профиль владельца отображается в выбранной Public-подпапке.',
    recipientRoot:
      '5.1 Расшаренный профиль по-прежнему отображается в корневой Public-папке техника-получателя.',
  },
};
