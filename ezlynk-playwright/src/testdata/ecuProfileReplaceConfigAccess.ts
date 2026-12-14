import { createRunName } from './runData.js';

const CASE_ID = 'AA-900539-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста; задаётся фикстурой перед подготовкой и входит в имена сущностей. */
const repeat = { index: 0 };

/** Модуль ECU: ECM или TCM. */
export type ConfigAccessModule = 'ECM' | 'TCM';

/**
 * Данные кейса AA-900539-001: смена ECM- и TCM-конфигураций нового профиля в визарде "Replace profile"
 * сбрасывает шару технику B с кастомного тира на "Full access".
 */
export const ECU_PROFILE_REPLACE_CONFIG_ACCESS = {
  caseId: CASE_ID,
  title: 'Смена конфигураций нового профиля при замене сбрасывает шару технику B на "Full access"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Исходный public-профиль — собственная копия "AAT-REAL ECMTCM 1" с меткой прогона (копия ' +
          'сохраняет кастомные тиры), расшаренная технику B с тиром "Tier #3" через окно "MY SHARED ECU ' +
          'PROFILES". У TCM на стенде нет конфигураций, кроме Default, поэтому в Preconditions создаются ' +
          'собственные Custom-конфигурации ECM и TCM с меткой прогона. ECM для выбора — "AAT-REAL ' +
          'Extended ECM" (последняя строка списка), TCM — собственная Custom.',
      },
    ],
  },
  repeat,
  calId: CAL_ID,
  /**
   * Email техника-получателя B читается только из окружения.
   * @returns Значение TECH_B_EMAIL.
   */
  get recipientEmail(): string {
    const value = process.env.TECH_B_EMAIL;
    if (!value) throw new Error('Не задана переменная окружения TECH_B_EMAIL');
    return value;
  },
  /** Общий профиль стенда: только копируется и служит источником BIN-файлов. */
  templateProfileName: 'AAT-REAL ECMTCM 1',
  /**
   * Имя исходного профиля (копии) кейса.
   * @returns "AA-900539 source r<N> <метка прогона>".
   */
  get sourceName(): string {
    return createRunName(`AA-900539 source r${repeat.index}`);
  },
  /**
   * Имя собственной Custom-конфигурации модуля.
   * @param module — ECM или TCM.
   * @returns "AA-900539 <модуль> Custom r<N> <метка прогона>".
   */
  buildConfigName: (module: ConfigAccessModule): string =>
    createRunName(`AA-900539 ${module} Custom r${repeat.index}`),
  modules: ['ECM', 'TCM'] as ConfigAccessModule[],
  /** ECM-конфигурация для шага 2: Extended-конфигурация стенда, последняя строка длинного списка. */
  ecmTargetConfig: 'AAT-REAL Extended ECM',
  caseTier: 'Tier #3',
  fullAccessTier: 'Full access',
  noConfiguration: 'No configuration',
  defaultBadge: 'Default',
  /** Строка списка конфигураций по test-id: no-config, default-config, other-config-N. */
  configRowKinds: { noConfig: '_no-config', defaultConfig: '_default-config' },
  checkedClass: /(^|\s)check(\s|$)/,
  options: { replace: 'Replace profile', openInEditor: 'Open in Editor' },
  buttons: { next: 'Next', confirm: 'Confirm', ok: 'OK' },
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    config: /^\s*3\. Select configuration\s*$/i,
    info: /^\s*4\. Adjust profile info\s*$/i,
    notes: /^\s*5\. Add release notes\s*$/i,
    confirm: /^\s*6\. Confirm replacement\s*$/i,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  panelTitle: /^\s*PROFILE CONFIGURATION\s*$/i,
  fieldLabels: { ECM: 'ECM configuration', TCM: 'TCM configuration' },
  /** Узлы дерева мап ECU Editor: заголовок узла имеет id `main_menu_<id каталога>_title`. */
  treeNodeTitles: '.root-catalog [id^="main_menu_"][id$="_title"]',
  routes: {
    sharedByMe: '/wp/sharing/byme',
    customers: '/wp/customers',
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь вкладки "BINARIES & CONFIGURATIONS" public-профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildFiles: (id: number): string => `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/files`,
  },
  api: {
    /**
     * Формирует путь замены профиля на вновь созданный.
     * @param sourceId — Идентификатор исходного профиля.
     * @returns Путь запроса.
     */
    buildReplacement: (sourceId: number): string => `/api/ECUProfile/${sourceId}/Replacement/New`,
    /** Собственные (не Default) конфигурации Cal ID, которые показывает шаг "3. Select configuration". */
    myConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    profileMaps: '/api/ECUProfileMaps/',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    share: '/api/ecuProfileSharing/share',
  },
  /** Ответы стенда на копирование, публикацию, замену, списки и ECU Editor бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Одна попытка прокрутки списка, который подгружает строки порциями. */
  scrollAttemptMs: 5_000,
  treePollingMs: 1_000,
  /** Две сессии, две конфигурации, копия с публикацией, шара с тиром, файлы, замена, ECU Editor. */
  testTimeoutMs: 1_500_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    lists:
      '1.1 В длинном ECM-списке доступен вертикальный скролл; ECM и TCM списки содержат "No configuration" и доступные Default/Extended/Custom конфигурации.',
    ecmTick:
      '2.1 Иконка галочки появляется рядом с новой ECM-конфигурацией и исчезает рядом с предыдущей.',
    tcmTick:
      '3.1 Иконка галочки появляется рядом с новой TCM-конфигурацией и исчезает рядом с предыдущей.',
    infoStep: '4.1 Открывается шаг "4. Adjust profile info".',
    notesStep: '5.1 Открывается шаг "5. Add release notes".',
    confirmStep: '6.1 Открывается шаг "6. Confirm replacement".',
    replaced: '7.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '8.1 Модальное окно закрывается.',
    profileConfig:
      '9.1 В "PROFILE CONFIGURATION" отображаются выбранные новые ECM и TCM-конфигурации.',
    fullAccess:
      '10.1 Получателю доступны все мапы нового профиля, то есть после изменения конфигураций применён "Full access" вместо прежнего кастомного тира.',
  },
};
