import { createRunName } from './runData.w5.js';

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
  /** Путь раздела "Configurations". */
  configurationsPath: '/wp/ecuMapConfigs',
  /** Адрес страницы конфигурации, на которую визард переводит после создания: id берётся из URL. */
  configInfoUrl: /\/wp\/ecuMapConfigs\/(\d+)\/info$/,
  /** Запросы, которые отправляет само приложение в визарде и при удалении. */
  requests: {
    validateFile: '/api/ecuMapConfigs/validateFile',
    create: '/api/ecuMapConfigs',
    /**
     * Путь запроса удаления конфигурации.
     * @param id Идентификатор конфигурации.
     * @returns /api/ecuMapConfigs/<id>.
     */
    buildDelete: (id: number): string => `/api/ecuMapConfigs/${id}`,
  },
  /** Cal ID, который визард "Add configuration" требует связать с конфигурацией. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  configWizard: {
    sampleFileName: 'sample_config.csv',
    titles: {
      upload: /^\s*2\. Upload configuration file\s*$/i,
      name: /^\s*3\. Enter configuration name\s*$/i,
      calIds: /^\s*4\. Link Cal IDs\s*$/i,
      comments: /^\s*5\. Add private comments\s*$/i,
      notes: /^\s*6\. Add release notes\s*$/i,
    },
    createButton: /^\s*Create\s*$/i,
  },
  menu: { delete: /^\s*Delete\s*$/i },
  /** Задержка app-button (clickDelay 300 мс) с запасом: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Ответы стенда при создании и удалении конфигурации бывают дольше минуты. */
  slowResponseTimeoutMs: 120000,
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
