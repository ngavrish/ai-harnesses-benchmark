import { createRunName } from './runData.js';

const CASE_ID = 'AA-900676-001';

/**
 * Данные кейса AA-900676-001: редактируемая копия публичного профиля, созданная через меню имени
 * профиля в шапке ECU Editor ("Create editable copy"), получает выбранный рейт-тег "Rate B"
 * и отображается с ним в списке профилей DRAFT.
 */
export const ECU_PROFILE_EDITABLE_COPY_RATE = {
  caseId: CASE_ID,
  title:
    'Редактируемая копия через меню "Create editable copy" создаётся с выбранным рейт-тегом профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя копии из кейса с меткой прогона: копии параллельных прогонов не пересекаются. */
  copyName: createRunName('AA-900676 copy'),
  /** Рейт-тег копии из списка "RATE TAG" (общий справочник техника: только выбор). */
  rateTag: 'Rate B',
  profileMenu: {
    /** Кнопка с именем профиля в шапке ECU Editor. */
    toggle: '.ecu-editor-main-menu .dropdown-toggle span.ecu-profile-name',
    items: '.ecu-editor-main-menu .dropdown-menu li',
    createEditableCopy: 'Create editable copy',
  },
  rateDropdown: {
    host: 'app-ecu-profile-rate-dropdown',
    selected: 'app-dropdown-match-filter',
    item: 'app-dropdown-item',
    label: 'app-rate-label-name',
  },
  /** Ячейка рейт-тега в строке профиля списка. */
  rowRateLabel: 'app-ecu-profile-rate-picker app-rate-label-name',
  api: {
    /** Профиль по id: `rate.name` — сохранённый стендом рейт-тег. */
    profile: '/api/ECUProfile/',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    readOnly: '1.1 Профиль открыт в режиме Read-only.',
    profileMenu: '2.1 Открывается меню профиля с опцией "Create editable copy".',
    copyModal: '3.1 Открывается окно "CREATE EDITABLE COPY".',
    rateSelected: '4.1 В списке "RATE TAG" выбран "Rate B".',
    copyCreated: '5.1 Копия профиля создаётся с рейт-тегом "Rate B".',
    copyListed: '6.1 Копия с рейт-тегом "Rate B" отображается в списке профилей.',
  },
};
