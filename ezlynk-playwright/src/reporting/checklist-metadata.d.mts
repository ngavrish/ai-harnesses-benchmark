/**
 * Возвращает название теста из манифеста; отсутствие названия вызывает ошибку.
 * @param id — Идентификатор автоматизированной проверки.
 * @returns Название теста из манифеста.
 */
export function getTestTitle(id: string): string;
export const checklistUrl: string;
/**
 * Проверяет связь с исходным чеклистом и удаляет служебные префиксы идентификаторов из названия теста.
 * @param caseId — Идентификатор исходного сценария.
 * @param original — Исходное название автоматизированного теста.
 * @returns Название без повторяющихся служебных префиксов.
 */
export function formatChecklistTitle(caseId: string, original: string): string;
/**
 * Обновляет названия, описание, ссылки и русскую диагностику результата, сохраняя статус и идентификаторы истории.
 * @param result — Изменяемый объект результата Allure.
 * @returns Тот же объект с подготовленными метаданными отображения.
 */
export function applyChecklistMetadata(result: any): any;
/**
 * Формирует environment.properties с русскими названиями стенда и ссылки на чеклист, экранируя Unicode и пробелы ключей.
 * @param content — Исходный текст environment.properties.
 * @returns Текст метаданных окружения в формате Java properties.
 */
export function formatChecklistEnvironment(content?: string): string;
/**
 * Локализует название категории демонстрационной ошибки в JSON категорий Allure.
 * @param content — JSON-текст списка категорий.
 * @returns JSON-текст с локализованным названием категории.
 */
export function localizeChecklistCategories(content: string): string;
