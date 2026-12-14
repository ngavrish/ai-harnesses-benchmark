import { EXTENDED_CONFIG_MAPS } from './extendedConfigMaps.js';
import { createRunName } from './runData.js';
import { SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.js';

const CASE_ID = 'AA-900708-001';
const CAL_ID = SWITCH_CUSTOM_CONFIG.calId;

/** Номер повтора теста в именах данных кейса; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/**
 * Данные кейса AA-900708-001: выбор custom-конфигурации ECM через 3dot строки профиля →
 * "Switch configuration" оставляет в ECU Editor для ECM только custom-мапы ("CUSTOM ECM MAPS" без "ECM MAPS").
 * Локаторы и API окна "Switch configuration" — общие с кейсами AA-900496-001 и AA-900707-001.
 */
export const CUSTOM_CONFIG_MAPS = {
  caseId: CASE_ID,
  title: 'При выборе custom-конфигурации доступны только custom-мапы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL AA-900675 copy" — общий профиль стенда, менять его конфигурации нельзя. Профиль кейса — его ' +
          'черновая копия с меткой прогона. "AAT-REAL Custom ECM" на стенде нет: подготовка создаёт свою Custom ' +
          'ECM-конфигурацию из sample_config.csv, связанную с Cal ID, с меткой прогона. Cleanup возвращает ' +
          'записанные конфигурации, удаляет копию и конфигурацию.',
      },
    ],
  },
  readEnv: SWITCH_CUSTOM_CONFIG.readEnv,
  repeat,
  calId: CAL_ID,
  /** Собственный draft-профиль из данных кейса (только копируется). */
  sourceProfileName: EXTENDED_CONFIG_MAPS.sourceProfileName,
  /**
   * Имя профиля кейса — черновой копии исходного профиля.
   * @returns "AA-900708 copy r<N> <метка прогона>".
   */
  get profileName(): string {
    return createRunName(`AA-900708 copy r${repeat.index}`);
  },
  /**
   * Имя custom-конфигурации ECM кейса (замена "AAT-REAL Custom ECM").
   * @returns "AA-900708 Custom ECM r<N> <метка прогона>".
   */
  get customEcmName(): string {
    return createRunName(`AA-900708 Custom ECM r${repeat.index}`);
  },
  modules: EXTENDED_CONFIG_MAPS.modules,
  /** Тип конфигурации в API профиля после шага 4. */
  customType: 'Custom',
  menu: EXTENDED_CONFIG_MAPS.menu,
  buttons: EXTENDED_CONFIG_MAPS.buttons,
  routes: EXTENDED_CONFIG_MAPS.routes,
  api: EXTENDED_CONFIG_MAPS.api,
  /** Заголовки деревьев карт ECU Editor. */
  editorHeaders: SWITCH_CUSTOM_CONFIG.editorHeaders,
  buildExactPattern: SWITCH_CUSTOM_CONFIG.buildExactPattern,
  checkedClass: SWITCH_CUSTOM_CONFIG.checkedClass,
  uncheckedClass: SWITCH_CUSTOM_CONFIG.uncheckedClass,
  tickOpacity: SWITCH_CUSTOM_CONFIG.tickOpacity,
  switchModalTitle: SWITCH_CUSTOM_CONFIG.switchModalTitle,
  slowResponseTimeoutMs: SWITCH_CUSTOM_CONFIG.slowResponseTimeoutMs,
  editorLoadTimeoutMs: SWITCH_CUSTOM_CONFIG.editorLoadTimeoutMs,
  /** Таймаут теста: конфигурация, копирование, два переключения, ECU Editor и уборка. */
  testTimeoutMs: 720_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Switch configuration".',
    modal: '2.1 Открывается модальное окно "Switch configuration".',
    checked: '3.1 Выбранный вариант отмечен иконкой галочки.',
    closed: '4.1 Модальное окно закрывается.',
    maps: '5.1 Доступны только custom-мапы.',
  },
};
