import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900636-001';

/** Сведения о скачанном файле (data-model.md DownloadedCsv). */
export type DownloadedCsv = {
  /** Расширение имени файла в нижнем регистре. */
  extension: string;
  /** Первая строка содержимого без BOM. */
  firstLine: string;
  /** Содержимое непустое. */
  nonEmpty: boolean;
};

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900636 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900636 Custom ECM r${attempt}`);
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/** Данные кейса AA-900636-001: ссылка скачивания CSV-файла только у custom- и extended-конфигураций. */
export const CONFIGURATION_CSV_DOWNLOAD = {
  caseId: CASE_ID,
  title: 'CSV-файл скачивается по ссылке только у custom- и extended-конфигураций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          '("Add configuration", sample_config.csv) с меткой прогона; Cleanup удаляет её и скачанные ' +
          'файлы. Общие конфигурации только открываются и скачиваются.',
      },
    ],
  },
  buildCustomConfigName,
  buildExactPattern,
  routes: {
    configurations: '/wp/ecuMapConfigs',
    /**
     * Формирует путь страницы конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь вкладки "MAIN INFO" конфигурации.
     */
    buildConfigInfo: (id: number): string => `/wp/ecuMapConfigs/${id}/info`,
  },
  /** Запросы, которые отправляет само приложение (только для ожидания ответов). */
  api: {
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
    validateConfigFile: '/api/ecuMapConfigs/validateFile',
    /**
     * Формирует путь конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь API конфигурации.
     */
    buildConfig: (id: number): string => `/api/ecuMapConfigs/${id}`,
  },
  /** Визард "Add configuration": своя Custom ECM-конфигурация для Cal ID кейса. */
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
  /** Задержка app-button (clickDelay 300 мс) с запасом: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Ответы стенда при создании и удалении конфигурации бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Ожидание порции списка "Configurations". */
  loadTimeoutMs: 60_000,
  /** Адрес страницы конфигурации после клика по имени. */
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+(\/|$)/,
  pageTitle: /^Configurations - /,
  panelTitles: {
    configurationInfo: /^\s*configuration\s+info\s*$/i,
  },
  extendedName: 'AAT-REAL Extended ECM',
  defaultName: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
  /** Ожидаемые сведения скачанного CSV-файла sample_config.csv (data-model.md DownloadedCsv). */
  expectedCsv: {
    extension: '.csv',
    firstLine: '# Fields definitions and explanations',
    nonEmpty: true,
  } satisfies DownloadedCsv,
  selectors: {
    /** Ссылка "Download" рядом с именем файла в блоке "Configuration info". */
    downloadLink: '.download',
    tab: 'a.tab',
    panel: 'app-panel',
    panelHeader: 'app-panel-header',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
  },
  /** Адрес вкладки "MAIN INFO" страницы конфигурации. */
  mainInfoUrl: /\/wp\/ecuMapConfigs\/\d+\/info(\?.*)?$/,
  /** Активная вкладка страницы конфигурации. */
  activeTab: 'a.tab.active',
  mainInfoTab: /^\s*main\s+info\s*$/i,
  downloadTimeoutMs: 60_000,
  /** Таймаут теста: создание конфигурации визардом, три страницы конфигураций и удаление. */
  testTimeoutMs: 300_000,
  steps: {
    customDownloaded: '1.1 CSV-файл custom-конфигурации скачан',
    extendedMainInfo: '2.1 Открывается вкладка "MAIN INFO" extended-конфигурации',
    extendedDownloaded: '3.1 CSV-файл extended-конфигурации скачан',
  },
  expected:
    '4.1 На вкладке "MAIN INFO" default-конфигурации ссылка скачивания CSV-файла недоступна.',
};
