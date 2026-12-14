import { type ConfigModule, SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.js';
import { readRunTag } from './runData.js';

const CASE_ID = 'AA-900503-001';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

const { buildExactPattern } = SWITCH_CUSTOM_CONFIG;

/** Текст плейсхолдера ECU Editor профиля без конфигураций (Expected result 6.1). */
const EDITOR_PLACEHOLDER =
  'No configuration is currently selected for the ECU Profile. Use Switch configuration option to select configuration.';

/**
 * Данные кейса AA-900503-001: переключение черновой копии "AAT-REAL pub 5" на "No configuration" для
 * ECM и TCM сохраняется, а ECU Editor вместо списка мап показывает плейсхолдер.
 * Маршруты, API и локаторы окна "Switch configuration" — общие с кейсом AA-900496-001.
 */
export const SWITCH_NO_CONFIG = {
  caseId: CASE_ID,
  title: '"No configuration" сохраняется и скрывает список мап в ECU Editor',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Стендовые профили используют другие кейсы, поэтому профиль кейса — черновая копия "AAT-REAL pub 5" ' +
          '(ECM+TCM, Default-конфигурации) с меткой "<метка прогона>-r<N>". Cleanup закрывает ECU Editor, ' +
          'возвращает исходные конфигурации через 3dot → "Switch configuration" → "Confirm" и удаляет копию.',
      },
    ],
  },
  readEnv: SWITCH_CUSTOM_CONFIG.readEnv,
  runLabel,
  templateProfileName: SWITCH_CUSTOM_CONFIG.templateProfileName,
  templateProfileId: SWITCH_CUSTOM_CONFIG.templateProfileId,
  /**
   * Имя черновой копии шаблона — профиля кейса.
   * @returns "AA-900503 profile <метка прогона>-r<N>".
   */
  get profileName(): string {
    return `AA-900503 profile ${runLabel.suffix}`;
  },
  /** Модули профиля в порядке списков окна "Switch configuration". */
  modules: ['ECM', 'TCM'] as ConfigModule[],
  /** Суффикс test-id строки "No configuration" в списке модуля. */
  noConfigTestIdSuffix: '_no-config',
  /** Текст полей "ECM configuration" и "TCM configuration" без конфигурации (Expected result 5.1). */
  panelPlaceholder: buildExactPattern('No configuration'),
  /** Плейсхолдер ECU Editor вместо списка мап (Expected result 6.1). */
  editorPlaceholder: buildExactPattern(EDITOR_PLACEHOLDER),
  /** Таймаут теста: копирование, два переключения, редактор и уборка. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Switch configuration".',
    modal: '2.1 Открывается модальное окно "Switch configuration".',
    ecmChecked: '3.1 Опция "No configuration" в ECM-списке отмечена иконкой галочки.',
    tcmChecked: '4.1 Опция "No configuration" в TCM-списке отмечена иконкой галочки.',
    saved:
      '5.1 Модальное окно закрывается, а поля "ECM configuration" и "TCM configuration" содержат "No configuration".',
    editor: `6.1 Вместо списка мап отображается плейсхолдер "${EDITOR_PLACEHOLDER}".`,
  },
};
