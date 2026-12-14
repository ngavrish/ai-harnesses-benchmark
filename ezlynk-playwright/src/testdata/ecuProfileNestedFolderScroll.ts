import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900327-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const NAME_PREFIX = 'AA-900327';

/** Метка прогона и номер повтора теста; номер задаёт фикстура перед подготовкой. */
const runLabel = { variant: readRunTag(), repeat: 0 };

/**
 * Формирует имя записи кейса с меткой прогона и номером повтора.
 * @param kind Вид записи: подпапка или профиль.
 * @param index Порядковый номер записи (с 1).
 * @returns Имя записи, по которому она сортируется по номеру.
 */
function formatItemName(kind: 'folder' | 'profile', index: number): string {
  return `${NAME_PREFIX} ${kind} ${String(index).padStart(2, '0')} ${runLabel.variant}-r${runLabel.repeat}`;
}

/** Данные кейса AA-900327-001: прокрутка содержимого вложенной папки "AAT-REAL pub 5". */
export const ECU_PROFILE_NESTED_FOLDER_SCROLL = {
  caseId: CASE_ID,
  title: 'Содержимое вложенной папки прокручивается по вертикали',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Папка "AAT-REAL pub 5" в корне Cal ID на вкладке PUBLIC. */
  folder: { id: 2554, name: 'AAT-REAL pub 5' },
  /** Профиль-источник копий, которые публикуются в папку. */
  sourceProfile: { id: 38298, name: 'AAT-REAL pub 5' },
  /** Сколько подпапок и профилей создаёт подготовка: вместе больше порции загрузки (15). */
  folderCount: 14,
  profileCount: 2,
  /**
   * Имя подпапки кейса этого повтора.
   * @param index Номер подпапки (с 1).
   * @returns Имя подпапки.
   */
  getFolderName(index: number): string {
    return formatItemName('folder', index);
  },
  /**
   * Имя копии профиля кейса этого повтора.
   * @param index Номер копии (с 1).
   * @returns Имя копии.
   */
  getProfileName(index: number): string {
    return formatItemName('profile', index);
  },
  /** Записи этого варианта любого повтора (остатки прошлых прогонов). */
  get variantPattern(): RegExp {
    return new RegExp(`^${NAME_PREFIX} (folder|profile) \\d+ ${runLabel.variant}-r\\d+$`);
  },
  /** Записи этого повтора. */
  get runPattern(): RegExp {
    return new RegExp(
      `^${NAME_PREFIX} (folder|profile) \\d+ ${runLabel.variant}-r${runLabel.repeat}$`,
    );
  },
  copyOption: 'Copy',
  publishOption: 'Publish',
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  confirmPublishingTitle: /^\s*2\. Confirm publishing\s*$/i,
  /** Уменьшенное окно: видна только часть строк таблицы (строка 70 px, заголовки до 230 px). */
  viewport: { width: 1280, height: 420 },
  /** Сдвиг колесом мыши за один поворот, px. */
  wheelStepPx: 140,
  /** Предел поворотов колеса: 16+ строк по 70 px прокручиваются примерно за 10 поворотов. */
  maxWheelTurns: 60,
  routes: {
    folder: `/wp/ecuProfile/list/public/${CAL_ID}/folder/2554`,
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    createFolder: '/api/ecuProfileFolder',
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Копирование, публикация и удаление на стенде бывают дольше минуты. */
  slowRequestTimeoutMs: 150000,
  listTimeoutMs: 60000,
  testTimeoutMs: 900000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    nextRowsShown:
      '1.1 В видимой области появляются следующие профили и подпапки без потери, дублирования или изменения порядка записей.',
  },
};
