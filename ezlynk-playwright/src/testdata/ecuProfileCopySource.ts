import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900296-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Формирует имя черновика кейса с меткой прогона, чтобы варианты не пересекались.
 * @param role Роль черновика в кейсе: copy, source или derivative.
 * @returns Имя черновика.
 */
function formatCaseName(role: string): string {
  return `AA-900296 ${role} ${readRunTag()}`;
}

/** Данные кейса AA-900296-001: тултип иконки копии ведёт к оригиналу и сообщает об удалённом оригинале. */
export const ECU_PROFILE_COPY_SOURCE = {
  caseId: CASE_ID,
  title: 'Иконка копии ведёт к оригинальному ECU-профилю и сообщает об удалённом оригинале',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Существующий public-профиль техника A — оригинал копий кейса. */
  originalName: 'AAT-REAL ECMTCM public',
  /**
   * Профили, которые кейс не изменяет и не удаляет: 38292 "AAT-REAL AA-900675 copy"
   * (теперь копия удалённого профиля) и public-оригинал 39357.
   */
  protectedIds: [38292, 39357] as readonly number[],
  /** Замена "AAT-REAL AA-900675 copy": свежая черновая копия "AAT-REAL ECMTCM public". */
  get substituteName(): string {
    return formatCaseName('copy');
  },
  /** Промежуточный черновик, удаляемый до шага 1. */
  get sourceName(): string {
    return formatCaseName('source');
  },
  /** Копия удалённого профиля. */
  get derivativeName(): string {
    return formatCaseName('derivative');
  },
  editor: {
    menuToggle: '.ecu-editor-navbar-menu .dropdown-toggle',
    menuItems: '.ecu-editor-navbar-menu ul.dropdown-menu li',
    /** Опция меню public-профиля. */
    publicCopyOption: 'Create editable copy',
    /** Опция меню draft-профиля. */
    draftCopyOption: 'Create a copy',
    copyModal: 'app-ecu-profile-editable-copy-modal',
    createButton: 'Create',
  },
  tooltip: {
    /** Серая иконка копии: подсказка, внутри которой лежит источник профиля. */
    icon: 'app-hint-tooltip:has(app-ecu-profile-source) img[src*="copy-solid"]',
    content: 'app-hint-tooltip .tooltip-helper__content app-ecu-profile-source',
    link: 'a.source-link',
    /** Текст тултипа копии существующего профиля (пробелы между частями нормализуются). */
    originalText: /^\s*Derivative of\s+AAT-REAL ECMTCM public\s*$/,
    deletedText: /^\s*Derivative of a deleted ECU profile\s*$/,
  },
  /** Текст активной вкладки в DOM — "info"; заглавными его делает CSS. */
  infoTab: /^\s*info\s*$/i,
  routes: {
    editor: '/wp/ecueditor/',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
  },
  apiTimeoutMs: 60000,
  editorTimeoutMs: 60000,
  menuRetryTimeoutMs: 5000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    originalTooltip:
      '1.1 Отображается тултип "Derivative of " с именем исходного ECU-профиля "AAT-REAL ECMTCM public"; имя оригинала является ссылкой.',
    infoTab: '2.1 Открывается вкладка "INFO" страницы оригинального ECU-профиля.',
    deletedTooltip: '4.1 Отображается тултип "Derivative of a deleted ECU profile".',
  },
};
