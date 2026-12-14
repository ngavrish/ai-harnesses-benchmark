import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900551-001';

/** Данные кейса AA-900551-001: второй перенесённый одноимённый фолдер получает суффикс (2). */
export const PROFILE_FOLDER_SECOND_MOVE_SUFFIX = {
  caseId: CASE_ID,
  title: 'Второй перенесённый в папку назначения фолдер с дублирующим именем получает суффикс (2)',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя папки назначения "AA-900551 target" с меткой прогона (корень Cal ID). */
  get targetFolderName(): string {
    return createRunName('AA-900551 target');
  },
  /** Имя первой папки-источника "AA-900551 source 1" с меткой прогона (корень Cal ID). */
  get sourceOneFolderName(): string {
    return createRunName('AA-900551 source 1');
  },
  /** Имя второй папки-источника "AA-900551 source 2" с меткой прогона (корень Cal ID). */
  get sourceTwoFolderName(): string {
    return createRunName('AA-900551 source 2');
  },
  /** Имя вложенной папки "AA-900551" с меткой прогона (по одной в target, source 1 и source 2). */
  get nestedFolderName(): string {
    return createRunName('AA-900551');
  },
  /**
   * Строит имя перенесённой папки с номером в скобках.
   * @param index Номер в скобках.
   * @returns Имя вида "AA-900551 <метка> (N)".
   */
  buildSuffixedName(index: number): string {
    return `${createRunName('AA-900551')} (${index})`;
  },
  moveOption: 'Move',
  /** Тайм-аут теста: подготовка (шесть папок, перенос, поиск строк прокруткой корня Cal ID) дольше стандартного. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    table: '1.1 В таблице отображается папка "AA-900551".',
    menu: '2.1 Открывается дропдаун с опцией "Move".',
    modal: '3.1 Открывается модальное окно "MOVE 1 ITEM TO" со списком папок назначения.',
    target: '4.1 Папка "AA-900551 target" отмечена иконкой галочки.',
    closed: '5.1 Модальное окно закрывается.',
    gone: '5.2 Папка "AA-900551" отсутствует в таблице папки "AA-900551 source 2".',
    targetTable: '6.1 В таблице отображаются папки "AA-900551", "AA-900551 (1)" и "AA-900551 (2)".',
    targetNames:
      '6.2 Второй перенесённый фолдер получил имя "AA-900551 (2)"; имена "AA-900551" и "AA-900551 (1)" не изменились.',
  },
};
