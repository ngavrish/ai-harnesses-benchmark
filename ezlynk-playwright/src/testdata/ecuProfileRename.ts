import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900485-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Формирует имя профиля кейса с меткой прогона, чтобы варианты не пересекались.
 * @param label Часть имени, отличающая профиль кейса.
 * @returns Имя профиля с меткой прогона.
 */
function formatCaseName(label: string): string {
  return `AA-900485 ${label} ${readRunTag()}`;
}

/**
 * Данные кейса AA-900485-001: "Rename" из меню 3dot строки таблицы сохраняет уникальное имя,
 * а "Rename" из меню 3dot вкладки "INFO" принимает неизменённое имя профиля.
 */
export const ECU_PROFILE_RENAME = {
  caseId: CASE_ID,
  title: '"Rename" сохраняет уникальное имя и принимает неизменённое имя профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /**
   * Общий public-профиль техника A в корне Cal ID. Параллельные варианты харнеса находят его по имени
   * как источник копий, поэтому кейс переименовывает его собственную public-копию.
   */
  templateProfileName: 'AAT-REAL pub 5',
  /** Собственный public-профиль кейса в корне Cal ID (Preconditions): копия шаблона. */
  get profileName(): string {
    return formatCaseName('pub 5');
  },
  /** Уникальное имя шага 3 "AA-900485 renamed" с меткой прогона. */
  get renamedName(): string {
    return formatCaseName('renamed');
  },
  renameOption: 'Rename',
  publishOption: 'Publish',
  renameModal: 'app-rename-ecu-profile-modal',
  /** Текст заголовка окна в DOM. */
  renameModalTitle: /^\s*RENAME PROFILE\s*$/,
  saveButton: 'Save',
  nextButton: 'Next',
  /** Текст вкладки в DOM строчный ("info"); заглавными его делает CSS. */
  infoTab: /^\s*info\s*$/i,
  /** Заголовок второго шага визарда публикации. */
  publishConfirmTitle: /^\s*2\. Confirm publishing\s*$/i,
  routes: {
    /**
     * Формирует путь вкладки "INFO" профиля корня Cal ID.
     * @param kind Вкладка раздела "ECU Profiles".
     * @param id Идентификатор профиля.
     * @returns Путь страницы стенда.
     */
    buildInfo: (kind: 'public' | 'draft', id: number): string =>
      `/wp/ecuProfile/list/${kind}/${CAL_ID}/profile/${id}/info`,
    /**
     * Формирует шаблон адреса вкладки "INFO" public-профиля корня Cal ID.
     * @param id Идентификатор профиля.
     * @returns Регулярное выражение адреса.
     */
    buildPublicInfoUrl: (id: number): RegExp =>
      new RegExp(`/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/info(\\?.*)?$`),
  },
  api: {
    /**
     * Формирует путь сохранения имени профиля: PUT /api/ECUProfile/<id>/Name.
     * @param id Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildRename: (id: number): string => `/api/ECUProfile/${id}/Name`,
    /**
     * Формирует путь публикации профиля: POST /api/ECUProfile/<id>/Publish.
     * @param id Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
  },
  /** Ответы копирования, публикации и загрузки списков на стенде бывают дольше минуты. */
  apiTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    tableMenu: '1.1 Открывается дропдаун с опцией "Rename".',
    tableModal:
      '2.1 Открывается модальное окно "RENAME PROFILE"; редактируемое поле "Name" содержит текущее имя профиля.',
    nameEntered: '3.1 Поле "Name" содержит введённое уникальное имя.',
    renamedInTable: '4.1 Модальное окно закрывается, а в таблице отображается новое имя профиля.',
    infoOpened:
      '5.1 Открывается вкладка "INFO" переименованного профиля, на которой отображается новое имя.',
    infoMenu: '6.1 Открывается дропдаун с опцией "Rename".',
    infoModal:
      '7.1 Открывается модальное окно "RENAME PROFILE" с новым текущим именем в поле "Name".',
  },
};
