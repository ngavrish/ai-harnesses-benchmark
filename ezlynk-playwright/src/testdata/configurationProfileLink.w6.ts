import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900647-001';

/**
 * Формирует экранированный фрагмент регулярного выражения для текста.
 * @param text — Текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`, 'i');
}

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900647 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900647 Custom ECM r${attempt}`);
}

/**
 * Формирует имя своей черновой копии профиля кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900647 copy r<N> <метка прогона>".
 */
function buildCopyName(attempt: number): string {
  return createRunName(`AA-900647 copy r${attempt}`);
}

/**
 * Формирует адрес страницы профиля, открытой из вкладки "ECU PROFILES" конфигурации.
 * @param configId — Идентификатор конфигурации.
 * @param profileId — Идентификатор профиля.
 * @returns Регулярное выражение адреса.
 */
function buildProfilePageUrl(configId: string, profileId: number): RegExp {
  return new RegExp(`/wp/ecuMapConfigs/${configId}/ecu-profiles/${profileId}/info(\\?|$)`);
}

/**
 * Формирует заголовок вкладки браузера страницы профиля.
 * @param name — Имя профиля.
 * @returns Регулярное выражение "<имя> - EZ LYNK".
 */
function buildProfileTitle(name: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(name)}\\s*-\\s*EZ LYNK\\s*$`);
}

/**
 * Формирует ожидаемые хлебные крошки перехода от конфигурации к профилю.
 * @param configId — Идентификатор конфигурации.
 * @param configName — Имя конфигурации.
 * @param profileName — Имя профиля.
 * @returns Тексты и адреса ссылок крошек.
 */
function buildBreadcrumbs(configId: string, configName: string, profileName: string) {
  return {
    texts: [
      buildExactPattern('Configurations'),
      buildExactPattern(configName),
      buildExactPattern('ECU Profiles'),
      buildExactPattern(profileName),
    ],
    links: [
      '/wp/ecuMapConfigs',
      `/wp/ecuMapConfigs/${configId}/info`,
      `/wp/ecuMapConfigs/${configId}/ecu-profiles`,
    ],
  };
}

/** Данные кейса AA-900647-001: имя профиля в конфигурации открывает страницу выбранного ECU-профиля. */
export const CONFIGURATION_PROFILE_LINK = {
  caseId: CASE_ID,
  title: 'Имя профиля в конфигурации открывает страницу выбранного ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM" и её профиля "AAT-REAL AA-900675 copy": Preconditions создают ' +
          'свою Custom ECM-конфигурацию и черновую копию "AAT-REAL pub 5" с меткой прогона, переключают ECM ' +
          'копии на свою конфигурацию и открывают её вкладку "ECU PROFILES"; шаг 1 нажимает имя своей копии. ' +
          'Cleanup удаляет копию и конфигурацию.',
      },
    ],
  },
  buildExactPattern,
  buildCustomConfigName,
  buildCopyName,
  buildProfilePageUrl,
  buildProfileTitle,
  buildBreadcrumbs,
  /** Идентификатор конфигурации в адресе вкладки "ECU PROFILES". */
  configIdPattern: /\/wp\/ecuMapConfigs\/(\d+)\/ecu-profiles/,
  selectors: {
    profileName: '.profile-name-link',
    crumbs: 'app-breadcrumbs .breadcrumb-item',
    crumbTitle: '.item-title',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
    infoBlockTitle: 'ecu profile info',
  },
  /** Загрузка страницы профиля. */
  loadTimeoutMs: 60_000,
  /** Таймаут теста: конфигурация визардом, копия, переключение, переход и удаление. */
  testTimeoutMs: 480_000,
  steps: {
    url: '1.1 Открывается страница выбранного ECU-профиля (адрес профиля в конфигурации)',
    title: '1.1 Заголовок страницы — имя выбранного ECU-профиля',
    infoBlock: '1.1 На странице отображается блок "ECU PROFILE INFO" выбранного профиля',
    lastCrumb: '1.1 Имя выбранного ECU-профиля отображается на странице',
    crumbCount: '1.2 Хлебные крошки состоят из четырёх элементов',
    crumbLinks:
      '1.2 Ссылки хлебных крошек ведут к списку конфигураций, конфигурации и её списку профилей',
  },
  expected: '1.2 Хлебные крошки соответствуют переходу от конфигурации к выбранному профилю.',
};
