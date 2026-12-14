import { createRunName } from './runData.js';

const CASE_ID = 'AA-900643-001';

/**
 * Формирует экранированный фрагмент регулярного выражения для текста.
 * @param text — Текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`, 'i');
}

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900643 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900643 Custom ECM r${attempt}`);
}

/**
 * Формирует имя своей черновой копии профиля кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900643 copy r<N> <метка прогона>".
 */
function buildCopyName(attempt: number): string {
  return createRunName(`AA-900643 copy r${attempt}`);
}

/** Данные кейса AA-900643-001: вкладка "ECU PROFILES" показывает профили техника на конфигурации. */
export const CONFIGURATION_ECU_PROFILES = {
  caseId: CASE_ID,
  title: 'ECU Profiles показывает профили активного техника, использующие конфигурацию',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM" и её профиля "AAT-REAL AA-900675 copy": Preconditions создают ' +
          'свою Custom ECM-конфигурацию и черновую копию "AAT-REAL pub 5" с меткой прогона и переключают ECM ' +
          'копии на свою конфигурацию ("Switch configuration"); Cleanup удаляет копию и конфигурацию.',
      },
    ],
  },
  buildExactPattern,
  buildCustomConfigName,
  buildCopyName,
  /** Шаблон копии: public "AAT-REAL pub 5" техника A (Cal ID F_SUPERDUTY_1112_67LCA). */
  templateProfileId: 38298,
  /** Вкладки страницы конфигурации (регистр задаёт CSS). */
  tabs: {
    ecuProfiles: /^\s*ecu\s+profiles\s*\(\d+\)\s*$/i,
    /** Число профилей в названии вкладки "ECU PROFILES (N)". */
    counter: /\((\d+)\)/,
  },
  selectors: {
    tab: 'a.tab',
    row: 'app-table-body-row',
  },
  /** Сколько профилей техника используют свою конфигурацию кейса (только своя копия). */
  expectedProfileCount: 1,
  /** Загрузка списка профилей вкладки. */
  listTimeoutMs: 60_000,
  /** Таймаут теста: конфигурация визардом, копия, переключение, список и удаление. */
  testTimeoutMs: 480_000,
  steps: {
    copyRow: '1.1 В списке "ECU PROFILES" отображается профиль техника, использующий конфигурацию',
    rowCount: '1.1 Число профилей в списке "ECU PROFILES" равно числу в названии вкладки',
  },
  expected:
    '1.1 Отображается список профилей активного техника, которые используют выбранную конфигурацию.',
};
