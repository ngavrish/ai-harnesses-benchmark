import { createRunName } from './runData.js';

const CASE_ID = 'AA-900648-001';
const CONFIG_NAME = 'AA-900648 config';

/** Данные кейса AA-900648-001: вкладка "ECU PROFILES" конфигурации без профилей показывает плейсхолдер. */
export const CONFIGURATION_ECU_PROFILES_PLACEHOLDER = {
  caseId: CASE_ID,
  title: 'ECU Profiles без профилей отображает плейсхолдер',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Имя конфигурации "AA-900648 config" дополнено номером повтора и меткой прогона; визард ' +
          '"Add configuration" на стенде дополнительно требует выбрать Cal ID и пройти шаги комментариев.',
      },
    ],
  },
  /** Медленный стенд: вход и визард "Add configuration" занимают до нескольких минут. */
  testTimeoutMs: 300000,
  /** Ожидание отрисовки страницы конфигурации на медленном стенде. */
  pageTimeoutMs: 60000,
  /**
   * Имя своей Custom ECM конфигурации кейса: имя из кейса, номер повтора и метка прогона.
   * @param repeatIndex Номер повтора теста.
   * @returns "AA-900648 config r<N> <метка прогона>".
   */
  buildConfigName: (repeatIndex: number): string => createRunName(`${CONFIG_NAME} r${repeatIndex}`),
  /**
   * Путь вкладки MAIN INFO конфигурации.
   * @param id Идентификатор конфигурации.
   * @returns /wp/ecuMapConfigs/<id>/info.
   */
  buildMainInfoPath: (id: number): string => `/wp/ecuMapConfigs/${id}/info`,
  /**
   * Адрес вкладки ECU PROFILES конфигурации.
   * @param id Идентификатор конфигурации.
   * @returns Регулярное выражение адреса /wp/ecuMapConfigs/<id>/ecu-profiles.
   */
  buildEcuProfilesUrl: (id: number): RegExp => new RegExp(`/wp/ecuMapConfigs/${id}/ecu-profiles$`),
  tabs: { ecuProfiles: /^\s*ecu profiles\b/i },
  texts: {
    placeholderTitle: 'No ECU Profiles to display',
    placeholderMessage: 'No ECU Profile is currently using this configuration.',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    placeholderTitle: '1.1 Отображается плейсхолдер с заголовком "No ECU Profiles to display".',
    placeholderMessage:
      '1.2 В плейсхолдере отображается текст "No ECU Profile is currently using this configuration.".',
  },
};
