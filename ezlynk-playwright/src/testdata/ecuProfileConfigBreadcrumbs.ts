import { createRunName } from './runData.js';
const CASE_ID = 'AA-900348-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900348-001: имя конфигурации открывает её вкладку "MAIN INFO" с хлебными крошками профиля. */
export const ECU_PROFILE_CONFIG_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Имя конфигурации открывает её вкладку "MAIN INFO" с хлебными крошками профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Общий public-профиль техника A: не изменяется. */
  publicProfileName: 'AAT-REAL ECMTCM public',
  /** Имя draft-профиля кейса с меткой прогона. */
  get draftProfileName(): string {
    return createRunName('AA-900348 draft');
  },
  configurationName: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
  /** Подпись поля конфигурации ECM на вкладке "BINARIES & CONFIGURATIONS". */
  ecmConfigurationLabel: 'ECM configuration',
  editableCopyOption: 'Create editable copy',
  crumbs: {
    publicRoot: 'Public ECU Profiles',
    draftRoot: 'Draft ECU Profiles',
  },
  /** Тексты активных вкладок в DOM; заглавными их делает CSS. */
  mainInfoTab: /^\s*main info\s*$/i,
  infoTab: /^\s*info\s*$/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  /** Параметры списка папки Cal ID, как у таблицы стенда, но без постраничной разбивки. */
  listQuery: 'sortBy=name&sortDir=asc&skip=0&take=500&owner=3&source=3',
  slowTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    mainInfoTab: '1.1 Открывается вкладка "MAIN INFO" страницы конфигурации.',
    publicCrumbs:
      '1.2 Хлебные крошки содержат "Public ECU Profiles", F_SUPERDUTY_1112_67LCA, "AAT-REAL ECMTCM public" и "Ford 2011-2012 6.7L PK/CC - Engine_081423" в этом порядке.',
    profileInfoTab:
      '2.1 Открывается вкладка "INFO" исходного ECU-профиля "AAT-REAL ECMTCM public".',
    draftCrumbs:
      '3.1 Хлебные крошки содержат "Draft ECU Profiles", F_SUPERDUTY_1112_67LCA, "AA-900348 draft" и "Ford 2011-2012 6.7L PK/CC - Engine_081423" в этом порядке.',
  },
};
