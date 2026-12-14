import { type ConfigModule, SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.js';
import { readRunTag } from './runData.js';

const CASE_ID = 'AA-900505-001';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

const { buildExactPattern } = SWITCH_CUSTOM_CONFIG;

/** Тип конфигурации кейса для модуля: суффикс переключателя визарда "Add configuration" и бейдж поля. */
type MixedConfigType = { radio: 'custom' | 'extended'; label: string };

/** ECM — Custom, TCM — Extended (Preconditions кейса). */
const CONFIG_TYPES: Record<ConfigModule, MixedConfigType> = {
  ECM: { radio: 'custom', label: 'Custom' },
  TCM: { radio: 'extended', label: 'Extended' },
};

/**
 * Данные кейса AA-900505-001: в одном ECU-профиле ECM переключается на Custom-конфигурацию, а TCM — на
 * Extended; ECU Editor показывает CUSTOM ECM MAPS, CUSTOM TCM MAPS и TCM MAPS без ECM MAPS.
 * Маршруты, API и локаторы окна "Switch configuration" — общие с кейсом AA-900496-001.
 */
export const SWITCH_MIXED_CONFIG = {
  caseId: CASE_ID,
  title: 'ECM и TCM поддерживают разные типы конфигураций в одном профиле',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде у Cal ID F_SUPERDUTY_1112_67LCA нет Custom-конфигураций и Extended TCM, а стендовые профили ' +
          'используют другие кейсы. Подготовка создаёт свои Custom ECM и Extended TCM ("Add configuration", ' +
          'sample_config.csv) и черновую копию "AAT-REAL pub 5" (ECM+TCM, Default-конфигурации); всё с меткой ' +
          '"<метка прогона>-r<N>". Cleanup закрывает ECU Editor, возвращает исходные конфигурации через 3dot → ' +
          '"Switch configuration" → "Confirm" и удаляет копию и конфигурации.',
      },
    ],
  },
  readEnv: SWITCH_CUSTOM_CONFIG.readEnv,
  runLabel,
  /**
   * Имя черновой копии шаблона — профиля кейса.
   * @returns "AA-900505 profile <метка прогона>-r<N>".
   */
  get profileName(): string {
    return `AA-900505 profile ${runLabel.suffix}`;
  },
  /**
   * Имя конфигурации кейса для модуля.
   * @param module — ECM или TCM.
   * @returns "AA-900505 Custom ECM <метка прогона>-r<N>" или "AA-900505 Extended TCM <метка прогона>-r<N>".
   */
  buildConfigName: (module: ConfigModule): string =>
    `AA-900505 ${CONFIG_TYPES[module].label} ${module} ${runLabel.suffix}`,
  /** Модули профиля в порядке списков окна "Switch configuration". */
  modules: ['ECM', 'TCM'] as ConfigModule[],
  configTypes: CONFIG_TYPES,
  /**
   * Бейдж типа конфигурации в поле модуля блока "PROFILE CONFIGURATION".
   * @param module — ECM или TCM.
   * @returns Точный текст бейджа ("Custom" или "Extended").
   */
  buildBadge: (module: ConfigModule): RegExp => buildExactPattern(CONFIG_TYPES[module].label),
  /** Заголовки деревьев карт ECU Editor (Expected result 6.1). */
  editorHeaders: SWITCH_CUSTOM_CONFIG.editorHeaders,
  /** Таймаут теста: две конфигурации, копирование, два переключения, редактор и уборка. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Switch configuration".',
    modal: '2.1 Открывается модальное окно "Switch configuration".',
    ecmChecked: '3.1 ECM Custom-конфигурация отмечена иконкой галочки.',
    tcmChecked: '4.1 TCM Extended-конфигурация отмечена иконкой галочки.',
    saved:
      '5.1 Модальное окно закрывается; в "PROFILE CONFIGURATION" отображаются выбранные ECM Custom и TCM Extended конфигурации.',
    editor:
      '6.1 В ECU Editor отображаются "CUSTOM ECM MAPS", "CUSTOM TCM MAPS" и "TCM MAPS"; блок "ECM MAPS" отсутствует.',
  },
};
