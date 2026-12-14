export type RunStatus = 'passed' | 'failed' | 'broken' | 'skipped' | 'unknown';
export interface RunHistoryEntry {
  finishedAt: number;
  url: string;
  status: RunStatus;
}
export interface HistoryCell {
  userEnteredValue?: { stringValue?: string; formulaValue?: string; numberValue?: number };
  userEnteredFormat?: Record<string, unknown>;
  textFormatRuns?: Array<{ startIndex?: number; format: Record<string, unknown> }>;
}
export const WEB_RUN_HISTORY: {
  limit: number;
  timeZone: string;
  colors: Record<RunStatus, { red: number; green: number; blue: number }>;
  legacyBackgrounds: Record<'passed' | 'failed', { red: number; green: number; blue: number }>;
  background: { red: number; green: number; blue: number };
};
/**
 * Форматирует время завершения запуска в московском часовом поясе с точностью до секунды.
 * @param finishedAt — Время завершения в миллисекундах Unix.
 * @returns Дата и время в формате ДД.ММ.ГГГГ ЧЧ:ММ:СС.
 */
export function formatRunTimestamp(finishedAt: number): string;
/**
 * Читает историю из прежней ячейки со ссылкой или многострочного форматированного текста, отклоняя неизвестные форматы.
 * @param cell — Данные ячейки Google Sheets со значением и форматированием.
 * @returns Запуски, восстановленные из ячейки.
 */
export function readRunHistory(cell?: HistoryCell): Array<RunHistoryEntry & { timestamp: string }>;
/**
 * Объединяет историю по ссылкам, заменяет повторную запись актуальными данными и оставляет последние десять запусков.
 * @param cell — Ячейка с сохранённой историей.
 * @param additions — Новые записи запусков.
 * @returns История по убыванию времени завершения.
 */
export function mergeRunHistory(
  cell: HistoryCell,
  additions: RunHistoryEntry[],
): Array<RunHistoryEntry & { timestamp: string }>;
/**
 * Строит многострочную ячейку истории с отдельными ссылками и цветами каждого результата.
 * @param cell — Исходная ячейка для сохранения прочего форматирования.
 * @param additions — Новые записи запусков.
 * @returns Значение, формат и фрагменты текста для записи через Sheets API.
 */
export function buildRunHistoryCell(
  cell: HistoryCell,
  additions: RunHistoryEntry[],
): Required<HistoryCell>;

/**
 * Размещает историю в десяти отдельных ячейках, используя цвета результатов из исходного документа.
 * @param cells — Сохранённые ячейки истории, включая прежний формат.
 * @param additions — Новые записи запусков.
 * @returns Десять ячеек со ссылками и фоном по статусу; оставшиеся позиции пустые.
 */
export function buildRunHistoryRows(
  cells: HistoryCell[],
  additions: RunHistoryEntry[],
): Required<HistoryCell>[];
