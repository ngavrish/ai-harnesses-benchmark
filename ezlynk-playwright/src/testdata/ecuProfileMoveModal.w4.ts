const CASE_ID = 'AA-900474-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const PUBLIC_ROOT = `/wp/ecuProfile/list/public/${CAL_ID}`;

/** Данные кейса AA-900474-001: окно "MOVE 1 ITEM TO" для профиля "AAT-REAL pub 3" на вкладке INFO. */
export const ECU_PROFILE_MOVE_MODAL = {
  caseId: CASE_ID,
  title:
    'Модальное окно "Move" показывает текущее размещение и блокирует перемещение без нового назначения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  profileName: 'AAT-REAL pub 3',
  sourceFolderName: 'AAT-REAL Folder with content',
  targetFolderName: 'AAT-REAL Target folder',
  moveOption: 'Move',
  cancelButtonText: /^\s*Cancel\s*$/,
  moveButtonText: /^\s*Move\s*$/,
  moveModalTitle: /^\s*MOVE 1 ITEM TO\s*$/,
  disabledClass: /\bdisabled\b/,
  enabledClass: /^(?!.*\bdisabled\b).*$/,
  routes: {
    publicRoot: PUBLIC_ROOT,
    /**
     * Формирует путь вкладки INFO профиля.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки INFO.
     */
    buildInfo: (id: number): string => `${PUBLIC_ROOT}/profile/${id}/info`,
    /**
     * Формирует путь подпапки PUBLIC.
     * @param id Идентификатор папки.
     * @returns Путь подпапки.
     */
    buildFolder: (id: number): string => `${PUBLIC_ROOT}/folder/${id}`,
  },
  api: {
    hierarchy: '/api/ecuProfileItems/hierarchy',
  },
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  scrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  wheelStepPx: 2000,
  /** Сколько ждать новой порции строк после прокрутки. */
  portionTimeoutMs: 12_000,
  /** Глубина спуска по папкам кейса от корня Cal ID до исходной подпапки. */
  maxFolderDepth: 3,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Move".',
    modal: '2.1 Открывается модальное окно "MOVE 1 ITEM TO".',
    tree: '2.2 Список содержит корневую папку Cal ID и подпапки дерева "PUBLIC (N)".',
    currentSelected:
      '2.3 Текущая подпапка профиля выбрана иконкой галочки, а кнопка "Move" неактивна.',
    tickMoved: '3.1 Иконка галочки появляется рядом с новой подпапкой и исчезает рядом с исходной.',
    moveEnabled: '3.2 Кнопка "Move" становится активной.',
  },
};
