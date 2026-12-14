import type { CaseCell, CaseMap } from './ecuProfileCopyChainMapEdits.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-900730-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900730-001: все типы "Blending" на мапе с 3D-графиком "Torque to Fuel Qty (EOM0)"
 * применяются кнопкой и клавишей Enter.
 */
export const THREE_DIMENSIONAL_BLENDING = {
  caseId: CASE_ID,
  title: 'Все типы blending на мапе с 3D-графиком применяются по кнопке или по Enter',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1" на стенде публичный, и его мапа EOM0 испорчена прежними прогонами (строка 600 = 15). ' +
          'Черновик "AA-900730 draft" с меткой прогона — копия "AAT-REAL pub 5" (тот же Cal ID и мапа) через ' +
          '3dot → "Copy". Столбца 40 в строке 600 нет: записываются столбцы 11, 37 и 74.',
      },
      {
        type: 'customer-decision',
        description:
          'Решение заказчика 07.12.2026: правильно поведение стенда. Блок "Blending" скрыт при выделении ' +
          'нескольких ячеек (строка 600, столбцы 11–74) и доступен для одной ячейки — шаги 4–5 выполняются для ' +
          'ячейки 600 RPM / 37 внутри диапазона; кнопки применения — "None", "Linear", "Quadratic" (ответ F.40). ' +
          'Отмена последнего действия — Ctrl+Z (отдельной кнопки отмены в редакторе нет).',
      },
    ],
  },
  calId: CAL_ID,
  templateName: 'AAT-REAL pub 5',
  profileName: createRunName('AA-900730 draft'),
  map: {
    path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
  } as CaseMap,
  /** Ячейки строки 600 RPM в столбцах 11, 37 и 74 (первая и последняя — границы диапазона 11–74). */
  cells: [
    { y: 1, x: 1, label: '11' },
    { y: 1, x: 2, label: '37' },
    { y: 1, x: 3, label: '74' },
  ] as CaseCell[],
  rowLabel: '600',
  /** Индекс одиночной ячейки (столбец 37) в массиве cells. */
  singleIndex: 1,
  blendingTypes: ['None', 'Linear', 'Quadratic'],
  noBlendingType: 'None',
  /** Значение, вводимое в "Adjust" перед Enter, и его отображение в ячейке. */
  enterValue: '10',
  enterText: '10.0',
  adjustPrefix: '=',
  undoKey: 'Control+z',
  activeClass: /(^|\s)blending-menu-active(\s|$)/,
  hiddenClass: /(^|\s)ng-hide(\s|$)/,
  selectedClass: /(^|\s)sheet-map-cell-selected(\s|$)/,
  menu: { copy: 'Copy', openInEditor: 'Open in Editor', delete: 'Delete' },
  deleteItemModalTitle: /^\s*delete 1 item\s*$/i,
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    /**
     * Формирует путь корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @returns Путь страницы.
     */
    buildRoot: (kind: 'public' | 'draft'): string => `/wp/ecuProfile/list/${kind}/${CAL_ID}`,
    /**
     * Формирует путь вкладки INFO профиля.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @param id — Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo: (kind: 'public' | 'draft', id: number): string =>
      `/wp/ecuProfile/list/${kind}/${CAL_ID}/profile/${id}/info`,
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    /**
     * Формирует путь списка корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @returns Путь запроса с параметрами UI.
     */
    buildList: (kind: 'public' | 'draft'): string =>
      `/api/ECUProfile/list/${kind}/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0`,
  },
  editorTimeoutMs: 120_000,
  selectionTimeoutMs: 5_000,
  copyTimeoutMs: 180_000,
  /** Копия, открытие редактора, шесть применений Blending с отменой и удаление черновика. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    button: '4.1 Blending всех типов применён.',
    enter: '5.1 Blending всех типов применён.',
  },
};
