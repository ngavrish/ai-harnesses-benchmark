const CASE_ID = 'AA-900699-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900699-001: "Switch configuration" меню профиля ECU Editor открывает визард
 * смены конфигурации с предвыбранными текущими ECM-/TCM-конфигурациями.
 */
export const ECU_EDITOR_SWITCH_CONFIG_WIZARD = {
  caseId: CASE_ID,
  title:
    '"Switch configuration" открывает визард смены конфигурации с предвыбранными текущими ECM/TCM-конфигурациями',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный публичный профиль техника A (общие данные стенда: только чтение, визард без "Confirm"). */
  profileName: 'AAT-REAL ECMTCM 1',
  /** Текущие конфигурации профиля кейса по модулям. */
  configurations: {
    ECM: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
    TCM: 'Ford 2011-2014 6.7L PK/CC - Transmission_091422',
  },
  switchOption: 'Switch configuration',
  wizardTitle: 'Switch configuration',
  api: {
    profile: '/api/ECUProfile/',
    /** Список PUBLIC корня Cal ID с параметрами интерфейса: без них стенд возвращает только папки. */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0`,
  },
  apiTimeoutMs: 120000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    option: '2.1 Опция "Switch configuration" доступна.',
    wizard:
      '3.1 Открывается визард смены конфигурации; для модуля ECM/TCM предварительно выбрана текущая конфигурация.',
  },
};

/** Модуль ECU-профиля в визарде смены конфигурации. */
export type SwitchWizardModule = keyof typeof ECU_EDITOR_SWITCH_CONFIG_WIZARD.configurations;
