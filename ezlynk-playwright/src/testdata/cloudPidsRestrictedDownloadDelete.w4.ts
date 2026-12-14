import { buildSevenZipArchive, type ArchiveFile } from './cloudPidsRestrictedSort.w4.js';

const CASE_ID = 'AA-901304-001';

/**
 * Формирует имя конфигурации кейса с меткой варианта харнеса.
 * @returns Имя вида "AA-901304 restricted config <вариант>".
 */
function formatConfigurationName(): string {
  return `AA-901304 restricted config ${process.env.BENCH_VARIANT || 'local'}`;
}

/**
 * Формирует имя дополнительной конфигурации на случай, если других конфигураций на вкладке нет.
 * @returns Имя вида "AA-901304 other config <вариант>".
 */
function formatOtherConfigurationName(): string {
  return `AA-901304 other config ${process.env.BENCH_VARIANT || 'local'}`;
}

/**
 * Собирает архив конфигурации (7z с одним XML-файлом).
 * @param name Имя конфигурации; имя архива — имя с расширением .7z.
 * @returns Архив конфигурации.
 */
function buildArchive(name: string): ArchiveFile {
  return {
    name: `${name}.7z`,
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchive('AA-901304.xml'),
  };
}

/** Данные кейса AA-901304-001: скачивание Restricted-конфигурации по имени и её удаление. */
export const CLOUD_PIDS_RESTRICTED_DOWNLOAD_DELETE = {
  caseId: CASE_ID,
  title:
    'Скачивание отдельной Restricted-конфигурации и её удаление через модальное окно "Confirm configuration removal"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  formatConfigurationName,
  formatOtherConfigurationName,
  buildArchive,
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    restricted: '/api/admin/cloudpids/configurations/restricted',
    download: '/api/admin/cloudpids/configurations/restricted/archives/download',
  },
  texts: {
    confirmTitle: 'Confirm configuration removal',
    delete: /^\s*Delete\s*$/u,
    ok: /^\s*OK\s*$/u,
  },
  expected: {
    downloaded: '1.1 Браузер скачивает файл конфигурации "AA-901304 restricted config".',
    stays: '1.2 Конфигурация остаётся в списке вкладки "RESTRICTED".',
    modalOpened: '2.1 Открывается модальное окно "Confirm configuration removal".',
    modalClosed: '3.1 Модальное окно "Confirm configuration removal" закрывается.',
    removed:
      '3.2 Конфигурация "AA-901304 restricted config" больше не отображается в списке вкладки "RESTRICTED".',
    othersStay: '3.3 Остальные конфигурации на вкладке "RESTRICTED" остаются в списке.',
  },
  pageLoadTimeoutMs: 60_000,
  /** Ожидание строки конфигурации в списке, мс. */
  rowWaitMs: 10_000,
  /** Дедлайн теста: создание конфигурации ждёт окончания чужой обработки, мс. */
  testTimeoutMs: 300_000,
};
