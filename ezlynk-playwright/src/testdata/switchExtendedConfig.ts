import { readRunTag } from './runData.js';
/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

const CASE_ID = 'AA-900499-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Модуль ECU-профиля, для которого создаётся Extended-конфигурация. */
export type ConfigModule = 'ECM' | 'TCM';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/**
 * Данные кейса AA-900499-001: переключение черновой копии "AAT-REAL pub 5" на Extended-конфигурации
 * ECM и TCM сохраняется, а ECU Editor показывает и CUSTOM, и стандартные деревья карт.
 */
export const SWITCH_EXTENDED_CONFIG = {
  caseId: CASE_ID,
  title: 'Extended-конфигурация показывает CUSTOM и стандартные мапы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде у Cal ID F_SUPERDUTY_1112_67LCA нет Extended-конфигурации TCM, а стендовые профили ' +
          'используют другие кейсы. Подготовка создаёт свои Extended ECM и TCM ("Add configuration", ' +
          'sample_config.csv) и черновую копию "AAT-REAL pub 5" (ECM+TCM, Default-конфигурации); всё с ' +
          'меткой "<метка прогона>-r<N>". Cleanup возвращает исходные конфигурации и удаляет данные кейса.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  runLabel,
  calId: CAL_ID,
  /** Шаблон профиля кейса: public "AAT-REAL pub 5" (ECM+TCM, Default-конфигурации). */
  templateProfileName: 'AAT-REAL pub 5',
  templateProfileId: 38298,
  /**
   * Имя черновой копии шаблона — профиля кейса.
   * @returns "AA-900499 profile <метка прогона>-r<N>".
   */
  get profileName(): string {
    return `AA-900499 profile ${runLabel.suffix}`;
  },
  /**
   * Имя Extended-конфигурации модуля.
   * @param module — ECM или TCM.
   * @returns "AA-900499 Extended <модуль> <метка прогона>-r<N>".
   */
  buildConfigName: (module: ConfigModule): string =>
    `AA-900499 Extended ${module} ${runLabel.suffix}`,
  /** Модули профиля в порядке списков окна "Switch configuration". */
  modules: ['ECM', 'TCM'] as ConfigModule[],
  /** Суффикс test-id переключателя типа Extended на шаге 1 визарда "Add configuration". */
  extendedTypeRadio: 'type-extended',
  menu: {
    switchConfiguration: 'Switch configuration',
    openInEditor: 'Open in Editor',
    delete: 'Delete',
    copy: 'Copy',
  },
  buttons: {
    confirm: 'Confirm',
    create: 'Create',
    delete: 'Delete',
    ok: 'OK',
  },
  configWizard: {
    sampleFileName: 'sample_config.csv',
    titles: {
      upload: /^\s*2\. Upload configuration file\s*$/i,
      name: /^\s*3\. Enter configuration name\s*$/i,
      calIds: /^\s*4\. Link Cal IDs\s*$/i,
      comments: /^\s*5\. Add private comments\s*$/i,
      notes: /^\s*6\. Add release notes\s*$/i,
    },
  },
  panelTitle: 'PROFILE CONFIGURATION',
  switchModalTitle: buildExactPattern('Switch configuration'),
  /** Тип исходных конфигураций ECM и TCM копии шаблона (до переключения). */
  originalConfigType: 'Default',
  /** Значение бейджа типа конфигурации в поле профиля. */
  badges: { extended: buildExactPattern('Extended') },
  fieldLabels: { ECM: 'ECM configuration', TCM: 'TCM configuration' } as Record<
    ConfigModule,
    string
  >,
  /** Заголовки деревьев карт ECU Editor из Expected result 6.1 (проверяется видимость каждого). */
  editorHeaders: [
    buildExactPattern('CUSTOM ECM MAPS'),
    buildExactPattern('ECM MAPS'),
    buildExactPattern('CUSTOM TCM MAPS'),
    buildExactPattern('TCM MAPS'),
  ],
  /** Класс выбранной строки списка конфигураций окна "Switch configuration". */
  checkedClass: /(^|\s)check(\s|$)/,
  /** Прозрачность иконки галочки выбранной строки. */
  tickOpacity: '1',
  buildExactPattern,
  routes: {
    configurations: '/wp/ecuMapConfigs',
    /**
     * Формирует путь страницы конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь вкладки "MAIN INFO" конфигурации.
     */
    buildConfigInfo: (id: number): string => `/wp/ecuMapConfigs/${id}/info`,
    /**
     * Формирует путь вкладки профиля в корне Cal ID.
     * @param folder — PUBLIC или DRAFT.
     * @param id — Идентификатор профиля.
     * @param tab — "info" или "files" ("BINARIES & CONFIGURATIONS").
     * @returns Путь вкладки профиля.
     */
    buildProfileTab: (folder: 'public' | 'draft', id: number, tab: 'info' | 'files'): string =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/${tab}`,
    /**
     * Формирует путь ECU Editor профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь вкладки ECU Editor.
     */
    buildEditor: (id: number): string => `/wp/ecueditor/${id}`,
  },
  api: {
    configs: '/api/ecuMapConfigs',
    configsQuery: 'sortBy=version&sortDir=desc&skip=0&take=200',
    validateConfigFile: '/api/ecuMapConfigs/validateFile',
    /**
     * Формирует путь конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь API конфигурации.
     */
    buildConfig: (id: number): string => `/api/ecuMapConfigs/${id}`,
    /**
     * Формирует путь ECU-профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь API профиля.
     */
    buildProfile: (id: number): string => `/api/ECUProfile/${id}`,
    /**
     * Формирует путь переключения конфигураций профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь API "switchConfig".
     */
    buildSwitchConfig: (id: number): string => `/api/ECUProfile/${id}/switchConfig`,
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
  },
  /** Задержка app-button (clickDelay 300 мс) с запасом: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Ответы стенда (копирование, списки, создание конфигураций) бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Загрузка ECU Editor в новой вкладке. */
  editorLoadTimeoutMs: 120_000,
  /** Появление строк не-Default конфигураций в окне "Switch configuration" (через секунды). */
  modalRowsTimeoutMs: 60_000,
  /** Таймаут теста: две конфигурации, копирование, переключение, редактор и уборка. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Switch configuration".',
    modal: '2.1 Открывается модальное окно "Switch configuration".',
    ecmChecked: '3.1 ECM Extended-конфигурация отмечена иконкой галочки.',
    tcmChecked: '4.1 TCM Extended-конфигурация отмечена иконкой галочки.',
    saved:
      '5.1 Модальное окно закрывается, а в "PROFILE CONFIGURATION" отображаются выбранные Extended-конфигурации.',
    editor:
      '6.1 В ECU Editor отображаются "CUSTOM ECM MAPS", "ECM MAPS", "CUSTOM TCM MAPS" и "TCM MAPS".',
  },
};
