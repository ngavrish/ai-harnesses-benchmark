import { readRunTag } from './runData.w5.js';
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

const CASE_ID = 'AA-900496-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Модуль ECU-профиля, для которого создаётся Custom-конфигурация. */
export type ConfigModule = 'ECM' | 'TCM';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/**
 * Данные кейса AA-900496-001: переключение ECU-профиля на Custom-конфигурации ECM и TCM сохраняется,
 * ECU Editor показывает только CUSTOM MAPS, копия и шара профиля остаются со своими конфигурациями.
 */
export const SWITCH_CUSTOM_CONFIG = {
  caseId: CASE_ID,
  title: 'Custom-конфигурация сохраняется и показывает только CUSTOM MAPS',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде у Cal ID F_SUPERDUTY_1112_67LCA нет Custom-конфигураций, а стендовые профили используют ' +
          'другие кейсы. Подготовка создаёт свои Custom ECM и TCM ("Add configuration", sample_config.csv), ' +
          'public-копию "AAT-REAL pub 5" (исходный профиль), её черновую копию и шару исходного профиля ' +
          'технику B; всё с меткой "<метка прогона>-r<N>".',
      },
    ],
  },
  readEnv: readRequiredEnv,
  runLabel,
  /**
   * Учётные данные техника-получателя B читаются только из окружения.
   * @returns Email техника B.
   */
  get recipientEmail(): string {
    return readRequiredEnv('TECH_B_EMAIL');
  },
  /**
   * Адрес стенда и учётные данные техника-получателя B читаются только из окружения.
   * @returns Адрес стенда, Email и пароль техника B.
   */
  get recipientCredentials(): { baseUrl: string; email: string; password: string } {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  calId: CAL_ID,
  /** Шаблон исходного профиля: public "AAT-REAL pub 5" (ECM+TCM, Default-конфигурации). */
  templateProfileName: 'AAT-REAL pub 5',
  templateProfileId: 38298,
  /** Префикс имён данных кейса: остатки ищутся по точному имени с меткой прогона и повтора. */
  namePrefix: 'AA-900496',
  /**
   * Имя исходного ECU-профиля (public-копия "AAT-REAL pub 5").
   * @returns "AA-900496 source <метка прогона>-r<N>".
   */
  get sourceName(): string {
    return `AA-900496 source ${runLabel.suffix}`;
  },
  /**
   * Имя черновой копии исходного профиля.
   * @returns "AA-900496 copy <метка прогона>-r<N>".
   */
  get copyName(): string {
    return `AA-900496 copy ${runLabel.suffix}`;
  },
  /**
   * Имя Custom-конфигурации модуля.
   * @param module — ECM или TCM.
   * @returns "AA-900496 Custom <модуль> <метка прогона>-r<N>".
   */
  buildConfigName: (module: ConfigModule): string =>
    `AA-900496 Custom ${module} ${runLabel.suffix}`,
  menu: {
    switchConfiguration: 'Switch configuration',
    openInEditor: 'Open in Editor',
    delete: 'Delete',
    copy: 'Copy',
    publish: 'Publish',
  },
  buttons: {
    confirm: 'Confirm',
    next: 'Next',
    create: 'Create',
    delete: 'Delete',
    ok: 'OK',
    publish: 'Publish',
  },
  /** Заголовки шагов визарда "Publish". */
  publishTitles: {
    selectFolder: /^\s*1\. Select folder to publish\s*$/i,
    confirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  /** Класс выбранного узла дерева визарда "Publish". */
  selectedClass: /\bselected\b/,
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
  /** Значения бейджа типа конфигурации в поле профиля. */
  badges: { custom: buildExactPattern('Custom') },
  fieldLabels: { ECM: 'ECM configuration', TCM: 'TCM configuration' } as Record<
    ConfigModule,
    string
  >,
  /** Заголовки деревьев карт ECU Editor. */
  editorHeaders: {
    customEcm: buildExactPattern('CUSTOM ECM MAPS'),
    customTcm: buildExactPattern('CUSTOM TCM MAPS'),
    ecm: buildExactPattern('ECM MAPS'),
    tcm: buildExactPattern('TCM MAPS'),
  },
  /** Класс выбранной строки списка конфигураций окна "Switch configuration". */
  checkedClass: /(^|\s)check(\s|$)/,
  /** Класс строки без выбора. */
  uncheckedClass: /^(?![\s\S]*(^|\s)check(\s|$))[\s\S]*$/,
  /** Прозрачность иконки галочки: видна у выбранной строки, скрыта у остальных. */
  tickOpacity: { shown: '1', hidden: '0' },
  buildExactPattern,
  routes: {
    onboarding: '/wp/onboarding',
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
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
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0',
    /**
     * Формирует путь публикации draft-профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь API публикации.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
  },
  loginTimeoutMs: 60_000,
  /** Ожидание шары в корне Cal ID техника B: шары появляются с задержкой. */
  recipientWaitMs: 180_000,
  recipientPollMs: 10_000,
  /** Нажатия "Publish" визарда: клик до готовности шага стенд молча отбрасывает, запрос не уходит. */
  publishClickAttempts: 3,
  /** Ожидание отправки запроса публикации после нажатия (ответ ждётся slowResponseTimeoutMs). */
  publishRequestTimeoutMs: 10_000,
  /** Задержка app-button (clickDelay 300 мс) с запасом: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Ответы стенда (копирование, публикация, шара, списки) бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Загрузка ECU Editor в новой вкладке. */
  editorLoadTimeoutMs: 120_000,
  /** Таймаут теста: две сессии, две конфигурации, копирование, публикация, шара, редактор и уборка. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Switch configuration".',
    modal: '2.1 Открывается модальное окно "Switch configuration".',
    ecmChecked:
      '3.1 Галочка отображается рядом с выбранной ECM Custom-конфигурацией и исчезает рядом с предыдущей.',
    tcmChecked:
      '4.1 Галочка отображается рядом с выбранной TCM Custom-конфигурацией и исчезает рядом с предыдущей.',
    saved:
      '5.1 Модальное окно закрывается; поля ECM и TCM исходного профиля содержат выбранные Custom-конфигурации.',
    editor:
      '6.1 В ECU Editor отображаются "CUSTOM ECM MAPS" и "CUSTOM TCM MAPS"; стандартные ECM/TCM MAPS отсутствуют.',
    copyUnchanged: '7.1 Конфигурации копии профиля остались без изменений.',
    shareUnchanged: '8.1 Конфигурации расшаренного профиля остались без изменений.',
  },
};
