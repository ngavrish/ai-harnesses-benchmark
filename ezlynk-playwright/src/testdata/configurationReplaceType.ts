import { CUSTOM_CONFIG_MAPS } from './customConfigMaps.js';
import { createRunName } from './runData.js';
import { SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.js';

const CASE_ID = 'AA-900657-001';

/** Номер повтора теста в именах данных кейса; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра (заголовки окон
 * переводятся в верхний регистр стилями, в DOM текст в обычном регистре).
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения без учёта регистра.
 */
function buildCaselessPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * Данные кейса AA-900657-001: 3dot на странице своей Custom-конфигурации → "Replace" → "OK" в окне
 * "EFFECT OF REPLACEMENT" открывает визард замены на шаге "1. SELECT TYPE" с выбранным текущим типом (Custom).
 */
export const CONFIGURATION_REPLACE_TYPE = {
  caseId: CASE_ID,
  title: '"Replace" предварительно выбирает текущий тип конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL Custom ECM" на стенде нет: подготовка создаёт свою Custom ECM-конфигурацию из ' +
          'sample_config.csv с меткой прогона. profile_1 — черновая копия "AAT-REAL AA-900675 copy" с меткой ' +
          'прогона, переключённая на эту конфигурацию (общий профиль не меняется). Cleanup закрывает визард ' +
          '"Cancel", удаляет копию и конфигурацию. Чекбокс "Don\'t show this again" не отмечается.',
      },
    ],
  },
  repeat,
  /**
   * Имя profile_1 — черновой копии "AAT-REAL AA-900675 copy".
   * @returns "AA-900657 copy r<N> <метка прогона>".
   */
  get profileName(): string {
    return createRunName(`AA-900657 copy r${repeat.index}`);
  },
  /**
   * Имя Custom ECM-конфигурации кейса (замена "AAT-REAL Custom ECM").
   * @returns "AA-900657 Custom ECM r<N> <метка прогона>".
   */
  get configName(): string {
    return createRunName(`AA-900657 Custom ECM r${repeat.index}`);
  },
  /** Тип конфигурации кейса в API. */
  customType: 'Custom',
  routes: { buildConfigInfo: SWITCH_CUSTOM_CONFIG.routes.buildConfigInfo },
  api: { buildConfig: SWITCH_CUSTOM_CONFIG.api.buildConfig },
  menu: { replace: 'Replace' },
  disclaimer: {
    title: buildCaselessPattern('EFFECT OF REPLACEMENT'),
    ok: 'OK',
  },
  wizard: {
    title: buildCaselessPattern('1. SELECT TYPE'),
    /** Суффиксы test-id радиокнопок типа: текущий (Custom) и второй вариант. */
    currentTypeRadio: 'type-custom',
    otherTypeRadio: 'type-extended',
    /** Подпись текущего типа в начале текста радиокнопки (за ней идёт описание варианта). */
    currentTypeLabel: /^\s*CUSTOM CONFIGURATION\b/i,
  },
  /** Класс отмеченной точки радиокнопки. */
  checkedDotClass: /(^|\s)checked(\s|$)/,
  /** Класс неотмеченной точки радиокнопки. */
  uncheckedDotClass: /^(?![\s\S]*(^|\s)checked(\s|$))[\s\S]*$/,
  buttonClickDelayMs: SWITCH_CUSTOM_CONFIG.buttonClickDelayMs,
  slowResponseTimeoutMs: CUSTOM_CONFIG_MAPS.slowResponseTimeoutMs,
  /** Таймаут теста: конфигурация, копирование, переключение, шаги и уборка. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Replace".',
    disclaimer: '2.1 Открывается окно "EFFECT OF REPLACEMENT".',
    wizard: '3.1 Открывается визард замены на шаге "1. SELECT TYPE".',
    currentType: '3.2 По умолчанию выбран текущий тип заменяемой конфигурации.',
  },
};
