import { type ConfigModule, SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.js';
import { readRunTag } from './runData.js';

const CASE_ID = 'AA-900501-001';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/**
 * Данные кейса AA-900501-001: переключение черновой копии "AAT-REAL pub 5" на Default-конфигурации ECM и
 * TCM сохраняется, а ECU Editor показывает только "ECM MAPS" и "TCM MAPS" без блоков CUSTOM.
 * Маршруты, API и локаторы окна "Switch configuration" — общие с кейсом AA-900496-001.
 */
export const SWITCH_DEFAULT_CONFIG = {
  caseId: CASE_ID,
  title: 'Default-конфигурация показывает стандартные ECM и TCM MAPS',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Стендовые профили используют другие кейсы, поэтому профиль кейса — черновая копия "AAT-REAL pub 5" ' +
          '(ECM+TCM) с меткой "<метка прогона>-r<N>". Копия сразу стоит на Default-конфигурациях, поэтому подготовка ' +
          'через 3dot → "Switch configuration" переводит её на "No configuration" для ECM и TCM. Cleanup ' +
          'закрывает ECU Editor, при необходимости возвращает исходные конфигурации копии и удаляет её.',
      },
    ],
  },
  readEnv: SWITCH_CUSTOM_CONFIG.readEnv,
  runLabel,
  /**
   * Имя черновой копии шаблона — профиля кейса.
   * @returns "AA-900501 profile <метка прогона>-r<N>".
   */
  get profileName(): string {
    return `AA-900501 profile ${runLabel.suffix}`;
  },
  /** Модули профиля в порядке списков окна "Switch configuration". */
  modules: ['ECM', 'TCM'] as ConfigModule[],
  /** Суффикс test-id строки Default-конфигурации в списке модуля. */
  defaultTestIdSuffix: '_default-config',
  /** Бейдж Default-конфигурации в поле модуля блока "PROFILE CONFIGURATION" (Expected result 5.1). */
  defaultBadge: SWITCH_CUSTOM_CONFIG.buildExactPattern('Default'),
  /** Заголовки деревьев карт ECU Editor (Expected result 6.1). */
  editorHeaders: SWITCH_CUSTOM_CONFIG.editorHeaders,
  /** Таймаут теста: копирование, три переключения, редактор и уборка. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Switch configuration".',
    modal: '2.1 Открывается модальное окно "Switch configuration".',
    ecmChecked: '3.1 ECM Default-конфигурация отмечена иконкой галочки.',
    tcmChecked: '4.1 TCM Default-конфигурация отмечена иконкой галочки.',
    saved:
      '5.1 Модальное окно закрывается, а в "PROFILE CONFIGURATION" отображаются выбранные Default-конфигурации.',
    editor:
      '6.1 В ECU Editor отображаются "ECM MAPS" и "TCM MAPS"; блоки CUSTOM ECM/TCM MAPS отсутствуют.',
  },
};
