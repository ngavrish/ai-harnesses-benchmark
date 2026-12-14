import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900550-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900550-001: перенос папки в папку с папкой того же имени добавляет номер в скобках. */
export const PROFILE_FOLDER_MOVE_NAME_SUFFIX = {
  caseId: CASE_ID,
  title:
    'Перенос папки в папку с таким же именем добавляет номер в скобках к имени перенесённой папки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Тайм-аут теста: подготовка создаёт 6 папок и открывает каждую корневую через UI. */
  testTimeoutMs: 600_000,
  /** Путь списка таблицы Cal ID, который запрашивает приложение (корень и подпапки). */
  publicListPath: `/api/ECUProfile/list/public/${CAL_ID}`,
  /**
   * Строит маршрут своей подпапки Cal ID по id из test-id её строки.
   * @param folderId Id подпапки.
   * @returns Путь страницы подпапки.
   */
  buildFolderRoute(folderId: number): string {
    return `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`;
  },
  /** Имя папки назначения "AA-900550 target" с меткой прогона (корень Cal ID). */
  get targetFolderName(): string {
    return createRunName('AA-900550 target');
  },
  /** Имя первой папки-источника "AA-900550 source 1" с меткой прогона (корень Cal ID). */
  get sourceOneFolderName(): string {
    return createRunName('AA-900550 source 1');
  },
  /** Имя второй папки-источника "AA-900550 source 2" с меткой прогона (корень Cal ID). */
  get sourceTwoFolderName(): string {
    return createRunName('AA-900550 source 2');
  },
  /** Имя вложенной папки "AA-900550" с меткой прогона (по одной в target, source 1 и source 2). */
  get nestedFolderName(): string {
    return createRunName('AA-900550');
  },
  /**
   * Строит имя перенесённой папки с номером в скобках.
   * @param index Номер в скобках.
   * @returns Имя вида "AA-900550 <метка> (N)".
   */
  buildSuffixedName(index: number): string {
    return `${createRunName('AA-900550')} (${index})`;
  },
  /** Номер в скобках в конце имени папки; группа 1 — число. */
  suffixPattern: /\((\d+)\)$/,
  moveOption: 'Move',
  moveModalTitle: /^\s*MOVE 1 ITEM TO\s*$/,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    sourceOneTable: '1.1 В таблице отображается папка "AA-900550".',
    sourceOneMenu: '2.1 Открывается дропдаун с опцией "Move".',
    sourceOneModal: '3.1 Открывается модальное окно "MOVE 1 ITEM TO" со списком папок назначения.',
    sourceOneTarget: '4.1 Папка "AA-900550 target" отмечена иконкой галочки.',
    sourceOneClosed: '5.1 Модальное окно закрывается.',
    sourceOneGone: '5.2 Папка "AA-900550" отсутствует в таблице папки-источника.',
    sourceTwoTable: '6.1 В таблице отображается папка "AA-900550".',
    sourceTwoMenu: '7.1 Открывается дропдаун с опцией "Move".',
    sourceTwoModal: '8.1 Открывается модальное окно "MOVE 1 ITEM TO" со списком папок назначения.',
    sourceTwoTarget: '9.1 Папка "AA-900550 target" отмечена иконкой галочки.',
    sourceTwoClosed: '10.1 Модальное окно закрывается.',
    sourceTwoGone: '10.2 Папка "AA-900550" отсутствует в таблице папки-источника.',
    targetTable:
      '11.1 В таблице отображаются папки "AA-900550", "AA-900550 (1)" и "AA-900550 (2)".',
    targetNames:
      '11.2 Папка, которая была в "AA-900550 target" до перемещений, сохраняет имя "AA-900550"; первая перенесённая папка получила имя "AA-900550 (1)", вторая — "AA-900550 (2)".',
    suffixIncrement:
      '11.3 Номер в скобках увеличивается на 1 с каждой следующей перенесённой папкой с тем же именем.',
  },
};
