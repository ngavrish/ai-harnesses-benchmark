import { createRunName } from './runData.js';
const CASE_ID = 'AA-900552-001';

/** Данные кейса AA-900552-001: номер N-го перенесённого одноимённого фолдера растёт на 1. */
export const PROFILE_FOLDER_NTH_MOVE_SUFFIX = {
  caseId: CASE_ID,
  title:
    'Номер в имени N-го перенесённого фолдера с дублирующим именем увеличивается на 1 при каждом переносе',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя папки назначения "AA-900552 target" с меткой прогона (корень Cal ID). */
  get targetFolderName(): string {
    return createRunName('AA-900552 target');
  },
  /** Имя папки-источника "AA-900552 source 1" с меткой прогона (корень Cal ID). */
  get sourceOneFolderName(): string {
    return createRunName('AA-900552 source 1');
  },
  /** Имя папки-источника "AA-900552 source 2" с меткой прогона (корень Cal ID). */
  get sourceTwoFolderName(): string {
    return createRunName('AA-900552 source 2');
  },
  /** Имя папки-источника "AA-900552 source 3" с меткой прогона (корень Cal ID). */
  get sourceThreeFolderName(): string {
    return createRunName('AA-900552 source 3');
  },
  /** Имя папки-источника "AA-900552 source 4" с меткой прогона (корень Cal ID). */
  get sourceFourFolderName(): string {
    return createRunName('AA-900552 source 4');
  },
  /** Имя вложенной папки "AA-900552" с меткой прогона (по одной в target и source 1–4). */
  get nestedFolderName(): string {
    return createRunName('AA-900552');
  },
  /**
   * Строит имя перенесённой папки с номером в скобках.
   * @param index Номер в скобках.
   * @returns Имя вида "AA-900552 <метка> (N)".
   */
  buildSuffixedName(index: number): string {
    return `${createRunName('AA-900552')} (${index})`;
  },
  moveOption: 'Move',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    sourceThreeTable: '1.1 В таблице отображается папка "AA-900552".',
    sourceThreeTarget: '4.1 Папка "AA-900552 target" отмечена иконкой галочки.',
    sourceThreeClosed: '5.1 Модальное окно закрывается.',
    sourceThreeGone: '5.2 Папка "AA-900552" отсутствует в таблице папки "AA-900552 source 3".',
    sourceFourTable: '6.1 В таблице отображается папка "AA-900552".',
    sourceFourTarget: '9.1 Папка "AA-900552 target" отмечена иконкой галочки.',
    sourceFourClosed: '10.1 Модальное окно закрывается.',
    sourceFourGone: '10.2 Папка "AA-900552" отсутствует в таблице папки "AA-900552 source 4".',
    targetTable:
      '11.1 В таблице отображаются папки "AA-900552", "AA-900552 (1)", "AA-900552 (2)", "AA-900552 (3)" и "AA-900552 (4)".',
    targetNames:
      '11.2 Третий перенесённый фолдер получил имя "AA-900552 (3)", четвёртый — "AA-900552 (4)": N увеличивается на 1 при каждом переносе фолдера с дублирующим именем; имена "AA-900552", "AA-900552 (1)" и "AA-900552 (2)" не изменились.',
  },
};
