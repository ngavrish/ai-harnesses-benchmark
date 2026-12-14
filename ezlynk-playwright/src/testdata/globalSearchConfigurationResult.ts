import { createRunName } from './runData.js';

const CASE_ID = 'AA-901010-001';
const CONFIG_NAME = 'AAT-REAL Custom ECM';

/** Данные кейса AA-901010-001: запись конфигурации в результатах глобального поиска и переход на её страницу. */
export const GLOBAL_SEARCH_CONFIGURATION_RESULT = {
  caseId: CASE_ID,
  title:
    'Запись конфигурации в результатах поиска показывает "Configuration" и имя конфигурации со ссылкой на страницу конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет конфигурации "AAT-REAL Custom ECM". Подготовка создаёт свою Custom ECM конфигурацию ' +
          '(Cal ID F_SUPERDUTY_1112_67LCA, sample_config.csv) с именем "AAT-REAL Custom ECM AA-901010 r<N> ' +
          '<метка прогона>"; запрос шага 1 — дословно "AAT-REAL Custom ECM".',
      },
    ],
  },
  /** Медленный стенд: вход, визард "Add configuration" и поиск занимают до нескольких минут. */
  testTimeoutMs: 300000,
  /** Поисковый запрос шага 1 (имя конфигурации из кейса). */
  query: CONFIG_NAME,
  /**
   * Имя своей Custom ECM конфигурации кейса: имя из кейса, номер повтора и метка прогона.
   * @param repeatIndex Номер повтора теста.
   * @returns "AAT-REAL Custom ECM AA-901010 r<N> <метка прогона>".
   */
  buildConfigName: (repeatIndex: number): string =>
    createRunName(`${CONFIG_NAME} AA-901010 r${repeatIndex}`),
  texts: { resultType: 'Configuration', resultColumn: 'Result', detailsColumn: 'Details' },
  /** Заголовок вкладки страницы конфигурации. */
  configPageTitle: 'Viewing Configuration - EZ LYNK',
  /**
   * Адрес страницы конфигурации (вкладка MAIN INFO).
   * @param id Идентификатор конфигурации.
   * @returns Регулярное выражение адреса /wp/ecuMapConfigs/<id>/info.
   */
  buildConfigPageUrl: (id: number): RegExp => new RegExp(`/wp/ecuMapConfigs/${id}/info$`),
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    searchRow:
      '1.1 В столбце "Result" указано "Configuration"; в столбце "Details" — "AAT-REAL Custom ECM".',
    configPage: '2.1 Открывается страница конфигурации "AAT-REAL Custom ECM".',
  },
};
