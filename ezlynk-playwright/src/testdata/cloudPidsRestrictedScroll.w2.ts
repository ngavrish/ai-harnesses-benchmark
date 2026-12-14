const CASE_ID = 'AA-901299-001';

/**
 * Формирует имя тестовой конфигурации кейса (и её архива) с меткой варианта харнеса и прогона.
 * @param tag — Метка прогона и порядковый номер конфигурации.
 * @returns Имя архива .7z.
 */
function formatConfigurationName(tag: string): string {
  return `AA-901299-${process.env.BENCH_VARIANT || 'local'}-${tag}.7z`;
}

/** Данные кейса AA-901299-001: прокрутка списка Restricted-конфигураций. */
export const CLOUD_PIDS_RESTRICTED_SCROLL = {
  caseId: CASE_ID,
  title:
    'Прокрутка списка Restricted-конфигураций подгружает записи без потерь, дублей и смены порядка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  formatConfigurationName,
  /** Префикс имён конфигураций кейса (поиск своих конфигураций и ожидание их обработки). */
  get configurationPrefix(): string {
    return `AA-901299-${process.env.BENCH_VARIANT || 'local'}-`;
  },
  /** Размер порции подгрузки списка: записей должно быть больше одной порции. */
  portionSize: 15,
  /** Сколько тестовых конфигураций можно создать в Preconditions. */
  maxCreatedConfigurations: 20,
  /** Доля высоты окна, на которую прокручивается колесо за шаг: каждая строка попадает в окно. */
  scrollStepRatio: 0.8,
  /** Предельное число шагов прокрутки. */
  maxScrollSteps: 200,
  /** Сколько ждать сдвига окна или подгрузки порции после шага прокрутки. */
  scrollWaitMs: 10000,
  /** Сколько ждать ответа приложения на поиск. */
  searchWaitMs: 30000,
  processingWaitMs: 120000,
  processingPollMs: 2000,
  testTimeoutMs: 300000,
  expected:
    '1.1 Прокрутка меняет видимый диапазон списка без потери, дублирования или изменения порядка существующих записей.',
};
