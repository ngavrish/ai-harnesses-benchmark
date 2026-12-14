import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900643-001';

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
 * @returns Имя "AA-900643 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900643 Custom ECM r${attempt}`);
}

/**
 * Формирует имя своей черновой копии профиля кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900643 copy r<N> <метка прогона>".
 */
function buildCopyName(attempt: number): string {
  return createRunName(`AA-900643 copy r${attempt}`);
}

/** Данные кейса AA-900643-001: вкладка "ECU PROFILES" показывает профили техника на конфигурации. */
export const CONFIGURATION_ECU_PROFILES = {
  caseId: CASE_ID,
  title: 'ECU Profiles показывает профили активного техника, использующие конфигурацию',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM" и её профиля "AAT-REAL AA-900675 copy": Preconditions создают ' +
          'свою Custom ECM-конфигурацию и черновую копию "AAT-REAL pub 5" с меткой прогона и переключают ECM ' +
          'копии на свою конфигурацию ("Switch configuration"); Cleanup удаляет копию и конфигурацию.',
      },
    ],
  },
  buildExactPattern,
  buildCustomConfigName,
  buildCopyName,
  /** Шаблон копии: public "AAT-REAL pub 5" техника A (Cal ID F_SUPERDUTY_1112_67LCA). */
  templateProfileId: 38298,
  /** Вкладки страницы конфигурации (регистр задаёт CSS). */
  tabs: {
    ecuProfiles: /^\s*ecu\s+profiles\s*\(\d+\)\s*$/i,
    /** Число профилей в названии вкладки "ECU PROFILES (N)". */
    counter: /\((\d+)\)/,
  },
  selectors: {
    tab: 'a.tab',
    row: 'app-table-body-row',
    /** 3dot-меню на вкладке "INFO" профиля и его пункты. */
    profileMenuButton: 'app-ecu-profile-context-menu .dropdown-icon',
    profileMenuItem: 'app-ecu-profile-context-menu app-context-menu-item',
    deleteModalButton: 'app-delete-ecu-item-modal app-button',
  },
  /** Вкладка "INFO" своей черновой копии (Cal ID шаблона); удаление по id, т.к. корень DRAFT отдаёт 15 строк. */
  buildCopyInfoRoute: (id: number): string =>
    `/wp/ecuProfile/list/draft/F_SUPERDUTY_1112_67LCA/profile/${id}/info`,
  routes: {
    configurations: '/wp/ecuMapConfigs',
    /**
     * Формирует путь вкладки "MAIN INFO" конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь вкладки.
     */
    buildConfigInfo: (id: number): string => `/wp/ecuMapConfigs/${id}/info`,
    /**
     * Формирует путь вкладки профиля Cal ID шаблона.
     * @param folder — PUBLIC или DRAFT.
     * @param id — Идентификатор профиля.
     * @param tab — Вкладка профиля.
     * @returns Путь вкладки.
     */
    buildProfileTab: (folder: 'public' | 'draft', id: number, tab: 'info' | 'files'): string =>
      `/wp/ecuProfile/list/${folder}/F_SUPERDUTY_1112_67LCA/profile/${id}/${tab}`,
  },
  /** Визард "Add configuration": своя Custom ECM-конфигурация кейса. */
  configWizard: {
    calId: 'F_SUPERDUTY_1112_67LCA',
    sampleFileName: 'sample_config.csv',
    titles: {
      upload: /^\s*2\. Upload configuration file\s*$/i,
      name: /^\s*3\. Enter configuration name\s*$/i,
      calIds: /^\s*4\. Link Cal IDs\s*$/i,
      comments: /^\s*5\. Add private comments\s*$/i,
      notes: /^\s*6\. Add release notes\s*$/i,
    },
    buttons: { create: 'Create', delete: 'Delete' },
  },
  /** Окно "Copy" профиля и окно "Switch configuration". */
  menu: { copy: 'Copy', switchConfiguration: 'Switch configuration' },
  buttons: { create: 'Create', ok: 'OK', confirm: 'Confirm' },
  /** Заголовок блока "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS". */
  configPanelTitle: 'PROFILE CONFIGURATION',
  /** Класс выбранной строки списка окна "Switch configuration". */
  checkedClass: /(^|\s)check(\s|$)/,
  mainInfoTab: /^\s*main\s+info\s*$/i,
  /** Адрес вкладки "MAIN INFO" страницы конфигурации. */
  mainInfoUrl: /\/wp\/ecuMapConfigs\/\d+\/info(\?.*)?$/,
  /** Задержка app-button (clickDelay 300 мс) с запасом: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Ответы стенда при создании конфигурации, копировании и удалении бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Запросы, которые отправляет само приложение (только для ожидания ответов). */
  api: {
    deleteItems: '/api/ecuProfileItems/delete',
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
    validateConfigFile: '/api/ecuMapConfigs/validateFile',
    /**
     * Формирует путь конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь API конфигурации.
     */
    buildConfig: (id: number): string => `/api/ecuMapConfigs/${id}`,
    /**
     * Формирует путь профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь API профиля.
     */
    buildProfile: (id: number): string => `/api/ECUProfile/${id}`,
    /**
     * Формирует путь переключения конфигураций профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь API переключения.
     */
    buildSwitchConfig: (id: number): string => `/api/ECUProfile/${id}/switchConfig`,
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
  },
  deleteText: 'Delete',
  /** Сколько профилей техника используют свою конфигурацию кейса (только своя копия). */
  expectedProfileCount: 1,
  /** Загрузка списка профилей вкладки. */
  listTimeoutMs: 60_000,
  /** Таймаут теста: конфигурация визардом, копия, переключение, список и удаление. */
  testTimeoutMs: 480_000,
  steps: {
    copyRow: '1.1 В списке "ECU PROFILES" отображается профиль техника, использующий конфигурацию',
    rowCount: '1.1 Число профилей в списке "ECU PROFILES" равно числу в названии вкладки',
  },
  expected:
    '1.1 Отображается список профилей активного техника, которые используют выбранную конфигурацию.',
};
