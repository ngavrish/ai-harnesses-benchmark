import { createRunName } from './runData.w5.js';
import { SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.w7.js';

const CASE_ID = 'AA-900627-001';

/** Номер повтора теста в имени конфигурации кейса; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/** Фильтр списка "Configurations": подпись, параметр запроса и значения в списке. */
export type ConfigFilter = {
  /** Порядковый номер выпадающего списка в панели фильтров: Module, Type, Cal ID. */
  index: number;
  label: string;
  param: string;
  options: string[];
};

/**
 * Данные кейса AA-900627-001: фильтры Module, Type и Cal ID на странице "Configurations" техника A
 * оставляют в списке только подходящие конфигурации, а сброс крестиком возвращает весь список.
 */
export const CONFIGURATION_FILTERS = {
  caseId: CASE_ID,
  title: 'Фильтры Module, Type и Cal ID оставляют соответствующие конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Конфигурации "AAT-REAL Custom ECM" на стенде нет. Подготовка создаёт свою custom ECM-конфигурацию ' +
          '"AA-900627 Custom ECM" с меткой прогона (визард "Add configuration", sample_config.csv, Cal ID ' +
          'F_SUPERDUTY_1112_67LCA); Cleanup сбрасывает фильтр "Cal ID" и удаляет эту конфигурацию.',
      },
    ],
  },
  repeat,
  /**
   * Имя своей custom ECM-конфигурации кейса (замена "AAT-REAL Custom ECM").
   * @returns "AA-900627 Custom ECM r<N> <метка прогона>".
   */
  get customConfigName(): string {
    return createRunName(`AA-900627 Custom ECM r${repeat.index}`);
  },
  filters: {
    module: { index: 0, label: 'Module', param: 'module', options: ['ECM', 'TCM'] },
    type: { index: 1, label: 'Type', param: 'type', options: ['Default', 'Extended', 'Custom'] },
    calId: { index: 2, label: 'Cal ID', param: 'calIds', options: [] },
  } satisfies Record<string, ConfigFilter>,
  values: {
    module: 'ECM',
    otherModule: 'TCM',
    type: 'Default',
    customType: 'Custom',
    calId: SWITCH_CUSTOM_CONFIG.calId,
  },
  configs: {
    fordEngine: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
    fordTransmission: 'Ford 2011-2014 6.7L PK/CC - Transmission_091422',
    realExtended: 'AAT-REAL Extended ECM',
  },
  routes: {
    configurations: SWITCH_CUSTOM_CONFIG.routes.configurations,
  },
  api: {
    configs: SWITCH_CUSTOM_CONFIG.api.configs,
  },
  buildExactPattern: SWITCH_CUSTOM_CONFIG.buildExactPattern,
  slowResponseTimeoutMs: SWITCH_CUSTOM_CONFIG.slowResponseTimeoutMs,
  /** Предел числа порций списка при прокрутке (по 15 строк). */
  maxPages: 40,
  /** Таймаут теста: создание конфигурации, шаги с подгрузкой списков и уборка. */
  testTimeoutMs: 420_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    moduleOpened: '1.1 Открывается список значений фильтра "Module".',
    moduleApplied: '2.1 В списке отображаются только конфигурации модуля "ECM".',
    moduleCleared: '3.1 Фильтр "Module" сброшен; в списке отображаются все доступные конфигурации.',
    typeOpened: '4.1 Открывается список значений фильтра "Type".',
    typeApplied: '5.1 В списке отображаются только конфигурации типа "Default".',
    typeCleared: '6.1 Фильтр "Type" сброшен; в списке отображаются все доступные конфигурации.',
    calIdOpened: '7.1 Открывается список значений фильтра "Cal ID".',
    calIdApplied: '8.1 В списке отображаются только конфигурации, связанные с выбранным Cal ID.',
  },
};
