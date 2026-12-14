import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900655-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900655 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900655 Custom ECM r${attempt}`);
}

/**
 * Формирует новое уникальное имя конфигурации: текст кейса "AA-900655-renamed", номер повтора и метка прогона.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900655-renamed r<N> <метка прогона>".
 */
function buildRenamedName(attempt: number): string {
  return createRunName(`AA-900655-renamed r${attempt}`);
}

/**
 * Формирует регулярное выражение точного совпадения текста с учётом регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function buildStrictPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Данные кейса AA-900655-001: переименование конфигурации в уникальное имя сохраняется. */
export const CONFIGURATION_RENAME_UNIQUE = {
  caseId: CASE_ID,
  title: 'Переименование конфигурации сохраняет уникальное имя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM", а общие данные менять нельзя: Preconditions создают свою ' +
          'Custom ECM-конфигурацию ("Add configuration", sample_config.csv) с меткой прогона; новое имя — ' +
          '"AA-900655-renamed" с меткой прогона. Cleanup переименовывает обратно и удаляет свою конфигурацию.',
      },
    ],
  },
  buildCustomConfigName,
  buildRenamedName,
  buildStrictPattern,
  /** Текст нового имени из кейса; имя с меткой прогона начинается с него. */
  caseRenamedName: 'AA-900655-renamed',
  api: {
    /** POST /api/ecuMapConfigs/<id>/rename. */
    rename: /^\/api\/ecuMapConfigs\/\d+\/rename$/i,
  },
  loadTimeoutMs: 60_000,
  /** Таймаут теста: создание конфигурации визардом, два переименования и удаление. */
  testTimeoutMs: 300_000,
  /** Пункты Expected results кейса; пункт 4.1 приходит фикстурой expectedResult. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    wizard: '2.1 Открывается визард переименования с текущим именем конфигурации.',
    input: '3.1 Поле содержит "AA-900655-renamed".',
  },
};
