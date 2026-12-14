import { createRunName } from './runData.w5.js';
import { SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.w7.js';

const CASE_ID = 'AA-900665-001';

/** Номер повтора теста в именах данных кейса; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/**
 * Данные кейса AA-900665-001: custom-конфигурация техника A без использующих её профилей, шар и копий
 * удаляется со своей страницы (3dot → "Delete" → подтверждение) и пропадает из списка "Configurations".
 */
export const CONFIGURATION_DELETE_UNUSED = {
  caseId: CASE_ID,
  title: 'Конфигурация без использующих её профилей, шар и копий удаляется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Конфигурация "AA-900665 config" создаётся визардом "Add configuration" (CUSTOM CONFIGURATION, ECM, ' +
          'sample_config.csv) с меткой прогона в имени; визард стенда требует шаг Cal ID — привязка Cal ID ' +
          'не делает конфигурацию используемой. Cleanup удаляет конфигурацию, если сценарий её не удалил.',
      },
    ],
  },
  repeat,
  /**
   * Имя конфигурации кейса.
   * @returns "AA-900665 config r<N> <метка прогона>".
   */
  get configName(): string {
    return createRunName(`AA-900665 config r${repeat.index}`);
  },
  routes: {
    buildConfigInfo: SWITCH_CUSTOM_CONFIG.routes.buildConfigInfo,
    configurations: SWITCH_CUSTOM_CONFIG.routes.configurations,
  },
  api: {
    configs: SWITCH_CUSTOM_CONFIG.api.configs,
    buildConfig: SWITCH_CUSTOM_CONFIG.api.buildConfig,
  },
  menu: { delete: 'Delete' },
  deleteModal: {
    title: /^\s*Delete this configuration\?\s*$/i,
    confirm: 'Delete',
  },
  buildExactPattern: SWITCH_CUSTOM_CONFIG.buildExactPattern,
  slowResponseTimeoutMs: SWITCH_CUSTOM_CONFIG.slowResponseTimeoutMs,
  /** Таймаут теста: создание конфигурации, шаги и уборка. */
  testTimeoutMs: 360_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Delete".',
    confirmation: '2.1 Открывается подтверждение удаления конфигурации.',
    deleted: '3.1 Конфигурация удалена.',
    absent: '4.1 Удалённая конфигурация отсутствует в списке.',
  },
};
