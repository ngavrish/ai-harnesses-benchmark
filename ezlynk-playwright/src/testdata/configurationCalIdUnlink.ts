import { createRunName } from './runData.js';

const CASE_ID = 'AA-900641-001';
/** Cal ID, связь с которым удаляется у обеих конфигураций кейса. */
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Тип своей конфигурации кейса. */
export type UnlinkConfigType = 'custom' | 'extended';

/**
 * Формирует имя своей ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param type — Тип конфигурации: custom или extended.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900641 Custom|Extended ECM r<N> <метка прогона>".
 */
function buildConfigName(type: UnlinkConfigType, attempt: number): string {
  const label = type === 'custom' ? 'Custom' : 'Extended';
  return createRunName(`AA-900641 ${label} ECM r${attempt}`);
}

/**
 * Формирует название шага проверки списка отвязываемых Cal ID на шаге подтверждения визарда.
 * @param type — Тип конфигурации: custom или extended.
 * @returns Текст шага отчёта.
 */
function buildUnlinkQueued(type: UnlinkConfigType): string {
  return `На шаге "Confirm update" визарда ${type}-конфигурации Cal ID ${CAL_ID} в списке "Cal IDs that will be unlinked"`;
}

/** Данные кейса AA-900641-001: удаление связи Cal ID обновляет список Cal ID конфигураций. */
export const CONFIGURATION_CAL_ID_UNLINK = {
  caseId: CASE_ID,
  title: 'Удаление связи Cal ID обновляет список Cal ID custom- и extended-конфигураций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM", а у общей "AAT-REAL Extended ECM" стенд не даёт отвязать ' +
          'F_SUPERDUTY_1112_67LCA (его используют ECU-профили). Preconditions создают свои Custom ECM и ' +
          'Extended ECM ("Add configuration", sample_config.csv, Cal ID F_SUPERDUTY_1112_67LCA) с меткой ' +
          'прогона; Cleanup удаляет их вместо повторной связи через "Link Cal IDs".',
      },
    ],
  },
  calId: CAL_ID,
  /** Точное совпадение текста Cal ID кейса. */
  calIdPattern: /^\s*F_SUPERDUTY_1112_67LCA\s*$/,
  buildConfigName,
  /** Пункт меню 3dot блока "LINKED CAL IDS". */
  linkOption: /^\s*Link Cal IDs\s*$/i,
  /** Заголовок шага выбора Cal ID визарда. */
  selectStepTitle: /^\s*1\.\s*Link Cal IDs\s*$/i,
  /** Заголовок шага подтверждения визарда. */
  confirmStepTitle: /^\s*2\.\s*Confirm update\s*$/i,
  /** Подпись списка отвязываемых Cal ID на шаге подтверждения. */
  toUnlinkCaption: /^\s*Cal IDs that will be unlinked\s*$/i,
  /** Класс строки Cal ID, уже связанного с конфигурацией. */
  preselectedClass: /(^|\s)preselected(\s|$)/,
  selectors: {
    menuButton: 'app-context-menu .dropdown-icon',
    menuItem: '.dropdown-container app-context-menu-item .title',
    wizard: 'app-link-calid-modal',
    visibleStep: 'app-link-calid-modal app-modal-wizard-step:not(.hidden-step)',
    stepTitle: 'app-modal-title .title',
    calIdRow: 'app-link-cal-ids li',
    calIdName: '.calid-name-column',
    calIdRowItem: '.data-list-item',
    toUnlinkBlock: '[test-id$="_to-unlink"]',
    toUnlinkCaption: '[test-id$="_to-unlink"] p',
    nextButton: 'app-modal-footer app-button[test-id$="_next"]',
    closeButton: 'app-modal-close-button',
  },
  routes: {
    customers: '/wp/customers',
    home: '/',
    onboarding: '/wp/onboarding',
  },
  api: {
    customers: '/api/Customer/list',
    /** Путь отвязки/перепривязки Cal ID конфигурации. */
    buildRelink: (id: string) => `/api/ecuMapConfigs/${id}/relink`,
  },
  /** Номер конфигурации в адресе её страницы. */
  configIdPattern: /\/wp\/ecuMapConfigs\/(\d+)/,
  /** Задержка app-button после появления шага: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 300,
  /** Ожидание запроса списка клиентов после входа; дольше — портал завис на загрузке. */
  portalBootTimeoutMs: 25_000,
  /** Попытки открыть визард "Link Cal IDs": стенд изредка отбрасывает клик по пункту меню. */
  wizardOpenAttempts: 3,
  /** Ожидание появления визарда после клика по пункту меню. */
  wizardOpenTimeoutMs: 20_000,
  /** Ожидание ответа стенда на отвязку. */
  relinkTimeoutMs: 60_000,
  /** Таймаут теста: две конфигурации визардом, две отвязки и удаление. */
  testTimeoutMs: 420_000,
  steps: {
    buildUnlinkQueued,
  },
  expected: {
    custom:
      '1.1 Список Cal ID custom-конфигурации обновлён: удалённая связь в нём не отображается.',
    extended:
      '3.1 Список Cal ID extended-конфигурации обновлён: удалённая связь в нём не отображается.',
  },
};
