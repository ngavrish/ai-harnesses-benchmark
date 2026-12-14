import { readRunTag } from './runData.js';
const CASE_ID = 'AA-901299-001';

/**
 * Формирует имя тестовой конфигурации кейса (и её архива) с меткой прогона.
 * @param index — Порядковый номер конфигурации кейса (с 1).
 * @returns Имя архива .7z.
 */
function formatConfigurationName(index: number): string {
  return `AA-901299-${readRunTag()}-${String(index).padStart(2, '0')}.7z`;
}

/** Данные кейса AA-901299-001: прокрутка списка Restricted-конфигураций. */
export const CLOUD_PIDS_RESTRICTED_SCROLL = {
  caseId: CASE_ID,
  title:
    'Прокрутка списка Restricted-конфигураций подгружает записи без потерь, дублей и смены порядка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  formatConfigurationName,
  /** Префикс имён конфигураций кейса (для ожидания их обработки). */
  get configurationPrefix(): string {
    return `AA-901299-${readRunTag()}-`;
  },
  /** Порядок списка по умолчанию: "Version" по убыванию. */
  sort: { sortBy: 'version', sortDir: 'desc' },
  /** Размер порции подгрузки списка: записей должно быть больше одной порции. */
  portionSize: 15,
  /** Сколько записей читать через API, чтобы получить весь список. */
  apiTake: 1000,
  /** Сколько тестовых конфигураций можно создать в Preconditions. */
  maxCreatedConfigurations: 20,
  /** Доля высоты окна, на которую прокручивается колесо за шаг: каждая строка попадает в окно. */
  scrollStepRatio: 0.8,
  /** Предельное число шагов прокрутки. */
  maxScrollSteps: 200,
  /** Сколько ждать сдвига окна или подгрузки порции после шага прокрутки. */
  scrollWaitMs: 10000,
  processingWaitMs: 120000,
  processingPollMs: 2000,
  testTimeoutMs: 300000,
  expected:
    '1.1 Прокрутка меняет видимый диапазон списка без потери, дублирования или изменения порядка существующих записей.',
};
