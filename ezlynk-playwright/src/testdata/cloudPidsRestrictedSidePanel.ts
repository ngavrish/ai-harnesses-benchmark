import { type ArchiveFile, buildSevenZipArchive } from './cloudPidsRestrictedApplyError.js';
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

/** Значения полей боковой панели, которые меняет кейс. */
export type SidePanelValues = { availableTo: string[]; privateComments: string };

const CASE_ID = 'AA-901305-001';

/** Данные кейса AA-901305-001: боковая панель Restricted-конфигурации. */
export const CLOUD_PIDS_RESTRICTED_SIDE_PANEL = {
  caseId: CASE_ID,
  title:
    'Боковая панель Restricted-конфигурации показывает её данные и позволяет править "Available to" и "Private comments"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Адрес AA web стенда из окружения.
   * @returns Значение WEB_BASE_URL.
   */
  get baseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /**
   * Архив тестовой Restricted-конфигурации варианта: один XML-файл; имя архива становится
   * названием конфигурации. Конфигурация остаётся на стенде и переиспользуется.
   * @returns Архив.
   */
  get archiveFile(): ArchiveFile {
    return {
      name: `AA-901305-${readRunTag()}.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(['AA-901305-0001.xml']),
    };
  },
  /** Зафиксированные исходные значения (Preconditions и Cleanup). */
  original: {
    availableTo: [] as string[],
    privateComments: 'AA-901305 original comments',
  } satisfies SidePanelValues,
  /**
   * Новые значения шага 2. "Available to" принимает только зарегистрированный логин: берётся логин
   * техника B (plus-адрес ящика стенд перестал принимать как зарегистрированный).
   * @returns "Available to" — логин TECH_B_EMAIL, "Private comments".
   */
  get updated(): SidePanelValues {
    return {
      availableTo: [readRequiredEnv('TECH_B_EMAIL')],
      privateComments: 'AA-901305 private comments',
    };
  },
  /** Пути API (сравниваются с pathname в нижнем регистре). */
  api: {
    /** Карточка restricted-конфигурации (:id — идентификатор). */
    details: '/api/admin/cloudpids/configurations/restricted/:id',
    /** Сохранение "Available to" боковой панели (PATCH {items}). */
    availableTo: '/api/admin/cloudpids/configurations/restricted/:id/availableto',
    /** Сохранение "Private comments" боковой панели (PATCH {comments}). */
    privateComments: '/api/admin/cloudpids/configurations/restricted/:id/privatecomments',
    /** Проверка логинов "Available to" (POST {items} → {invalidItems}). */
    validateAvailableTo: '/api/admin/cloudPids/configurations/restricted/availableTo/validate',
  },
  /** Заголовок боковой панели. */
  panelTitle: 'Configuration info',
  /** Заголовки полей боковой панели (в DOM, заглавными их делает CSS). */
  availableToTitle: /^\s*AVAILABLE TO\s*$/i,
  privateCommentsTitle: /^\s*Private comments\s*$/i,
  /** Подписи пар боковой панели. */
  pairKeys: {
    version: 'Version',
    name: 'Name',
    size: 'Size',
    contains: 'Contains',
    modifiedAt: 'Modified at',
  },
  /** Содержимое пары "Contains": число файлов архива (для одного файла стенд пишет "file"). */
  containsPattern: /^\s*(\d+\s+)?files?\s*$/u,
  /** Формат "Modified at" на стенде: M/D/YY, h:mm AM|PM. */
  modifiedAtPattern: /^\s*\d{1,2}\/\d{1,2}\/\d{2}, \d{1,2}:\d{2}\s?(AM|PM)\s*$/u,
  /** Подсказка поля поиска над таблицей. */
  searchPlaceholder: 'Search by configuration name or version',
  testTimeoutMs: 600_000,
  expectedVersion: '1.1 На боковой панели отображается версия.',
  expectedName: '1.2 Отображается имя.',
  expectedSize: '1.3 Отображается размер.',
  expectedContains: '1.4 Отображается поле "Contains".',
  expectedModifiedAt: '1.5 Отображается "Modified at".',
  expectedAvailableTo: '1.6 Отображается поле "Available to".',
  expectedPrivateComments: '1.7 Отображается поле "Private comments".',
  expected: '2.1 Поля "Available to" и "Private comments" можно редактировать на боковой панели.',
};
