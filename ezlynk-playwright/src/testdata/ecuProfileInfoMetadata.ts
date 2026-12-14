import { createRunName } from './runData.js';

const CASE_ID = 'AA-900330-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Формирует регулярное выражение подписи поля INFO без учёта регистра (заглавные буквы делает CSS).
 * @param label Подпись поля.
 * @returns Регулярное выражение полного совпадения с необязательным двоеточием.
 */
function formatLabelPattern(label: string): RegExp {
  return new RegExp(`^\\s*${label}:?\\s*$`, 'i');
}

/** Данные кейса AA-900330-001: вкладка "INFO" отображает метаданные профиля по владельцу, типу и модулям. */
export const ECU_PROFILE_INFO_METADATA = {
  caseId: CASE_ID,
  title: 'Вкладка "INFO" отображает метаданные профиля согласно владельцу, типу и модулям',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный оригинальный профиль техника A (PUBLIC, модули ECM и TCM). */
  originalName: 'AAT-REAL ECMTCM public',
  originalModules: ['ECM', 'TCM'] as const,
  /** Производный профиль с существующим оригиналом (DRAFT). */
  derivedCopyName: 'AAT-REAL AA-900675 copy',
  /** Профиль другого владельца, расшаренный технику A (PUBLIC). */
  otherOwnerName: 'AAT-REAL B rated',
  otherOwnerCompany: /^\s*AAT-ECU Tech B\s*$/,
  /** Draft-профиль. */
  draftName: 'AAT-REAL AA-900676 copy',
  /** Промежуточный черновик, удаляемый до шага 1 (имя с меткой прогона). */
  sourceName: createRunName('AA-900330 source'),
  /** Копия удалённого профиля (имя с меткой прогона). */
  derivativeName: createRunName('AA-900330 derivative'),
  /** ECM-only OEM-профиль (имя с меткой прогона). */
  oemName: createRunName('AA-900330 OEM'),
  /** Подписи полей INFO (app-pair-key). */
  labels: {
    calId: formatLabelPattern('Cal ID'),
    owner: formatLabelPattern('Owner'),
    source: formatLabelPattern('Source'),
    profileType: formatLabelPattern('Profile type'),
    added: formatLabelPattern('Added'),
    lastUpdated: formatLabelPattern('Last updated'),
    rate: formatLabelPattern('Rate'),
    ecmConfiguration: formatLabelPattern('ECM configuration type'),
    tcmConfiguration: formatLabelPattern('TCM configuration type'),
    anyConfiguration: /configuration type/i,
  },
  /** Порядок полей 4.1: "Owner" между "Cal ID" и "Source". */
  ownerOrder: ['cal id', 'owner', 'source'],
  /** Поля заметок INFO: суффикс test-id и заголовок блока. */
  notes: [
    { key: 'description', title: /^\s*public description\s*$/i },
    { key: 'addInfo', title: /^\s*private comments\s*$/i },
    { key: 'releaseNotes', title: /^\s*release notes\s*$/i },
  ],
  sourceTexts: {
    original: /^\s*Original\s*$/,
    derivativePrefix: /^\s*Derivative of\s+/,
    deleted: /^\s*Derivative of a deleted ECU profile\s*$/,
  },
  /** Допустимые значения полей типов конфигурации (1.5). */
  configurationTypes: /^\s*(Default|Custom|Extended)\s*$/,
  typeTexts: {
    proprietary: /^\s*Proprietary\s*$/,
    oem: /^\s*Proprietary\s*\/\s*OEM\s*$/,
  },
  /** Значения "Auto Share with vehicles" по полю isGeneric профиля. */
  autoShare: { on: 'YES', off: 'NO' },
  editor: {
    menuToggle: '.ecu-editor-main-menu .dropdown-toggle',
    menuItems: '.dropdown-menu li',
    publicCopyOption: 'Create editable copy',
    draftCopyOption: 'Create a copy',
    copyModal: 'app-ecu-profile-editable-copy-modal',
    createButton: 'Create',
  },
  /** Меню 3dot панели действий вкладки INFO. */
  infoMenu: {
    button: 'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    items: 'app-panel-action-bar-item app-ecu-profile-context-menu app-context-menu-item',
  },
  oemYes: /^\s*Yes\s*$/,
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    details: /^\s*4\. Add details\s*$/i,
  },
  routes: {
    editor: '/wp/ecueditor/',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    profile: '/api/ECUProfile/',
    createProfile: '/api/ECUProfile',
    folderList: '/api/ECUProfile/list/',
    allProfilesQuery: 'owner=3&source=3&take=1000',
  },
  editorTimeoutMs: 120000,
  menuRetryTimeoutMs: 5000,
  infoTimeoutMs: 60000,
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    fields:
      '1.1 Отображаются название профиля "AAT-REAL ECMTCM public" и поля "Cal ID", "Source", "Profile type", "Added", "Last updated", "Rate", "PUBLIC DESCRIPTION", "PRIVATE COMMENTS" и "RELEASE NOTES".',
    calId:
      '1.2 Поле "Cal ID" содержит название Cal ID F_SUPERDUTY_1112_67LCA и отдельной строкой годы, модель и двигатель применимых машин.',
    sourceDates:
      '1.3 Поле "Source" содержит "Original"; "Added" и "Last updated" содержат дату и время создания и последнего редактирования профиля "AAT-REAL ECMTCM public".',
    proprietaryTypes:
      '1.4 Поле "Profile type" содержит отдельную строку "Proprietary" для каждого имеющегося модуля, с плашкой модуля этой строки ("ECM" и/или "TCM").',
    configurationTypes:
      '1.5 Для выбранных владельцем конфигураций отображаются "ECM configuration type" и/или "TCM configuration type" со значением "Default", "Custom" или "Extended" согласно данным профиля.',
    rateAutoShare:
      '1.6 Поле "Rate" содержит рейт-тег и его описание; контрол "Auto Share with vehicles" содержит "NO" или "YES" согласно состоянию профиля.',
    derivativeSource:
      '2.1 Поле "Source" содержит ссылку "Derivative of " с именем оригинального ECU-профиля "AAT-REAL ECMTCM public" для "AAT-REAL AA-900675 copy" или текст "Derivative of a deleted ECU profile" для "AA-900330 derivative".',
    oemTypes:
      '3.1 Каждая строка "Profile type" содержит "Proprietary / OEM" и плашку модуля этой строки ("ECM" или "TCM").',
    oemNoConfiguration: '3.2 Поля типов конфигурации не отображаются.',
    ownerField:
      '4.1 Между "Cal ID" и "Source" отображается поле "Owner" с названием компании владельца "AAT-ECU Tech B".',
    otherOwnerRate:
      '4.2 Плашка рейт-тега отображается без описания; поля типов конфигурации не отображаются.',
    draftNoAutoShare: '5.1 Контрол "Auto Share with vehicles" не отображается.',
  },
};
