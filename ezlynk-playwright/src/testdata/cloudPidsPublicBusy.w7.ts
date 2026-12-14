import {
  buildSevenZipArchiveOf,
  formatPidsXml,
  type ArchiveFile,
} from './cloudPidsRestrictedSort.w7.js';
import { createRunName, readRunTag } from './runData.js';

const CASE_ID = 'AA-901276-001';

/**
 * Собирает архив 7z публичной конфигурации из XML-файлов с меткой прогона в именах.
 * @param label Метка архива из кейса ("AA-901276-large" или "AA-901276-second").
 * @param count Число XML-файлов.
 * @returns Архив вида "<метка> <метка прогона>.7z".
 */
function buildArchive(label: string, count: number): ArchiveFile {
  return {
    name: `${createRunName(label)}.7z`,
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchiveOf(
      Array.from({ length: count }, (_, index) => ({
        name: `${label}-${readRunTag()}-${index + 1}.xml`,
        content: formatPidsXml(index + 1),
      })),
    ),
  };
}

/**
 * Первая публичная конфигурация (шаг 1): крупный действительный архив. Тысячи новых XML-файлов
 * обрабатываются минуты, поэтому обработка ещё идёт во время шагов 3–4.
 * @returns Архив крупной конфигурации.
 */
function buildLargeArchive(): ArchiveFile {
  return buildArchive('AA-901276-large', 15_000);
}

/**
 * Вторая публичная конфигурация (шаг 3).
 * @returns Архив из одного XML-файла.
 */
function buildSecondArchive(): ArchiveFile {
  return buildArchive('AA-901276-second', 1);
}

/** Данные кейса AA-901276-001: загрузка публичной конфигурации во время применения другой. */
export const CLOUD_PIDS_PUBLIC_BUSY = {
  caseId: CASE_ID,
  title:
    'Загрузка публичной конфигурации во время применения другой показывает окно "Configuration cannot be applied" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  buildLargeArchive,
  buildSecondArchive,
  routes: { publicTab: '/wp/administration/cloudBasedPids/public' },
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    public: '/api/admin/cloudpids/configuration/public',
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
    partialUpload: '/api/admin/cloudpids/configuration/public/partialupload',
    fullUpload: '/api/admin/cloudpids/configuration/public/fullupload',
    statusTemplate: '/api/admin/cloudPids/configurations/:id/processingAttempts/last/status',
    restricted: '/api/admin/cloudpids/configurations/restricted',
  },
  texts: {
    submit: /^\s*Submit\s*$/u,
    fullUpdate: /^\s*Full update\s*$/iu,
    partialUpdate: /^\s*Partial update\s*$/iu,
    updateConfiguration: /^\s*Update configuration\s*$/u,
    confirm: /^\s*Confirm\s*$/u,
    ok: /^\s*OK\s*$/u,
    statistics: /Configuration update statistics/iu,
    fullyProcessed: 'Configuration is fully processed',
    processing: /Processing new configuration/u,
    cannotApplyTitle: 'Configuration cannot be applied',
  },
  /** Статус обработки, при котором стенд не принимает другую конфигурацию. */
  inProgressStatus: 'InProgress',
  pageLoadTimeoutMs: 60_000,
  /** Предзагрузка архива (исходный — около 50 МБ), мс. */
  uploadTimeoutMs: 180_000,
  /** Расчёт статистики мастера (во время обработки — десятки секунд), мс. */
  statisticsTimeoutMs: 180_000,
  /** Ожидание окончания обработки (своей или чужой), мс. */
  processingWaitMs: 420_000,
  processingPollMs: 3_000,
  /** Дедлайн теста: подготовка, обработка крупного архива и восстановление исходного, мс. */
  testTimeoutMs: 1_200_000,
};
