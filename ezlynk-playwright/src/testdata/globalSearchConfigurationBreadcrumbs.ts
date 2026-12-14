import { createRunName } from './runData.js';

const CASE_ID = 'AA-901011-001';
const CONFIG_NAME = 'AAT-REAL Custom ECM';

/** Данные кейса AA-901011-001: переход по имени найденной конфигурации на её экран и хлебные крошки. */
export const GLOBAL_SEARCH_CONFIGURATION_BREADCRUMBS = {
  caseId: CASE_ID,
  title:
    'Нажатие на имя найденной конфигурации открывает её экран с хлебными крошками "Configurations" > имя конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет конфигурации "AAT-REAL Custom ECM". Подготовка создаёт свою Custom ECM конфигурацию ' +
          '(Cal ID F_SUPERDUTY_1112_67LCA, sample_config.csv) с именем "AAT-REAL Custom ECM AA-901011 r<N> ' +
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
   * @returns "AAT-REAL Custom ECM AA-901011 r<N> <метка прогона>".
   */
  buildConfigName: (repeatIndex: number): string =>
    createRunName(`${CONFIG_NAME} AA-901011 r${repeatIndex}`),
  /** Заголовок вкладки экрана конфигурации. */
  configPageTitle: 'Viewing Configuration - EZ LYNK',
  /**
   * Адрес экрана конфигурации (вкладка MAIN INFO).
   * @param id Идентификатор конфигурации.
   * @returns Регулярное выражение адреса /wp/ecuMapConfigs/<id>/info.
   */
  buildConfigPageUrl: (id: number): RegExp => new RegExp(`/wp/ecuMapConfigs/${id}/info$`),
  breadcrumbs: {
    /** Число элементов цепочки: "Configurations" > имя конфигурации. */
    count: 2,
    rootTitle: 'Configurations',
    /** Адрес ссылки "Configurations" — список конфигураций. */
    rootHref: /^\/wp\/ecuMapConfigs$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    configPage: '2.1 Открывается экран конфигурации "AAT-REAL Custom ECM".',
    breadcrumbs: '2.2 Хлебные крошки: "Configurations" > "AAT-REAL Custom ECM".',
  },
};
