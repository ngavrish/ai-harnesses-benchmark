import type { UnlinkConfigType } from './configurationCalIdUnlink.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-900642-001';
/** Cal ID, связь с которым создаётся у обеих конфигураций кейса. */
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Формирует имя своей ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param type — Тип конфигурации: custom или extended.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900642 Custom|Extended ECM r<N> <метка прогона>".
 */
function buildConfigName(type: UnlinkConfigType, attempt: number): string {
  const label = type === 'custom' ? 'Custom' : 'Extended';
  return createRunName(`AA-900642 ${label} ECM r${attempt}`);
}

/** Данные кейса AA-900642-001: создание связи Cal ID обновляет список Cal ID конфигураций. */
export const CONFIGURATION_CAL_ID_LINK = {
  caseId: CASE_ID,
  title: 'Создание связи Cal ID обновляет список Cal ID custom- и extended-конфигураций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM", а у общей "AAT-REAL Extended ECM" стенд не даёт отвязать ' +
          'F_SUPERDUTY_1112_67LCA (его используют ECU-профили), и общие данные менять нельзя. Preconditions ' +
          'создают свои Custom ECM и Extended ECM с меткой прогона и снимают у них связь с Cal ID кейса; ' +
          'Cleanup удаляет свои конфигурации.',
      },
    ],
  },
  calId: CAL_ID,
  buildConfigName,
  /** Класс строки Cal ID, выбранной на шаге "1. Link Cal IDs". */
  selectedClass: /(^|\s)selected(\s|$)/,
  /** Подпись списка связываемых Cal ID на шаге подтверждения. */
  toLinkCaption: /^\s*Cal IDs that will be linked\s*$/i,
  selectors: {
    toLinkBlock: '[test-id$="_to-link"]',
    toLinkCaption: '[test-id$="_to-link"] p',
  },
  /** Таймаут теста: две конфигурации визардом, две отвязки, две связи и удаление. */
  testTimeoutMs: 600_000,
  expected: {
    customWizard: '1.1 Открывается визард "Link Cal IDs" на шаге "1. LINK CAL IDS".',
    customClosed: '2.1 Визард закрывается.',
    customLinked:
      '2.1 Список Cal ID custom-конфигурации обновлён: в нём отображается Cal ID F_SUPERDUTY_1112_67LCA.',
    extendedWizard: '4.1 Открывается визард "Link Cal IDs" на шаге "1. LINK CAL IDS".',
    extendedClosed: '5.1 Визард закрывается.',
    extendedLinked:
      '5.1 Список Cal ID extended-конфигурации обновлён: в нём отображается Cal ID F_SUPERDUTY_1112_67LCA.',
  },
};
