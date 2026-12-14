import { createRunName } from './runData.js';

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
