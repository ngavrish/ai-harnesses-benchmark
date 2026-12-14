import { getWebCase, webChecklist } from './web-checklist.mjs';
import { localizeResultDiagnostics } from './russian-diagnostics.mjs';
import { readFileSync } from 'node:fs';
const catalog = JSON.parse(
  readFileSync(new URL('../../docs/test-cases.json', import.meta.url), 'utf8'),
);
const manifest = JSON.parse(
  readFileSync(new URL('../../docs/auth/traceability.json', import.meta.url), 'utf8'),
);
/**
 * Возвращает название теста из манифеста; отсутствие названия вызывает ошибку.
 * @param id — Идентификатор автоматизированной проверки.
 * @returns Название теста из манифеста.
 */
export function getTestTitle(id) {
  const entry = manifest.tests.find((test) => test.id === id);
  if (!entry?.title) throw new Error(`Не задано название проверки для ${id}`);
  return entry.title;
}
export const checklistUrl = webChecklist.source.checklistUrl;
/**
 * Проверяет связь с исходным чеклистом и удаляет служебные префиксы идентификаторов из названия теста.
 * @param caseId — Идентификатор исходного сценария.
 * @param original — Исходное название автоматизированного теста.
 * @returns Название без повторяющихся служебных префиксов.
 */
export function formatChecklistTitle(caseId, original) {
  const source = getWebCase(caseId) ? { Title: getWebCase(caseId).title } : catalog.cases[caseId];
  if (!source) throw new Error(`Отсутствует исходный сценарий для ${caseId}`);
  const oldPrefix = `${caseId}: ${source.Title} — `;
  const check = original.startsWith(oldPrefix) ? original.slice(oldPrefix.length) : original;
  return check.replace(/^(?:AA-\d+-\d+|WEB-\d+|API-\d+|NATIVE-\d+|E2E-\d+)[:\s]+/, '');
}
/**
 * Обновляет названия, описание, ссылки и русскую диагностику результата, сохраняя статус и идентификаторы истории.
 * @param result — Изменяемый объект результата Allure.
 * @returns Тот же объект с подготовленными метаданными отображения.
 */
export function applyChecklistMetadata(result) {
  const caseId = (result.labels || []).find((label) => label.name === 'checklistCaseId')?.value;
  const automationId = (result.labels || []).find((label) => label.name === 'automationId')?.value;
  if (automationId) {
    result.name = getTestTitle(automationId);
    result.labels = result.labels.filter(
      (label) => !['parentSuite', 'suite', 'subSuite'].includes(label.name),
    );
    result.labels.push({ name: 'suite', value: 'Аутентификация' });
  } else if (caseId) result.name = formatChecklistTitle(caseId, result.name);
  if (caseId) {
    const relationship = (result.labels || []).find(
      (label) => label.name === 'coverageRelationship',
    )?.value;
    result.description = `${getWebCase(caseId)?.title || catalog.cases[caseId].Title}\nПокрытие: ${relationship === 'direct' ? 'проверка сценария чеклиста' : 'дополнительная проверка, связанная со сценарием чеклиста'}.`;
  }
  result.links = (result.links || []).filter(
    (link) => !['AA Regression — Google checklist', 'Ручные чеклисты'].includes(link.name),
  );
  result.links.push({ type: 'link', name: 'Ручные чеклисты', url: checklistUrl });
  return localizeResultDiagnostics(result);
}

/**
 * Формирует environment.properties с русскими названиями стенда и ссылки на чеклист, экранируя Unicode и пробелы ключей.
 * @param content — Исходный текст environment.properties.
 * @returns Текст метаданных окружения в формате Java properties.
 */
export function formatChecklistEnvironment(content = '') {
  const decoded = content
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\ /g, ' ');
  const values = Object.fromEntries(
    decoded
      .split(/\r?\n/)
      .filter((line) => line.includes('='))
      .map((line) => {
        const at = line.indexOf('=');
        return [line.slice(0, at), line.slice(at + 1)];
      }),
  );
  const fields = {
    'Ручные чеклисты': checklistUrl,
    'Тестовый стенд': values['Тестовый стенд'] || values.QA_web || 'Не указан',
  };
  // Java properties need escaped spaces in keys and Unicode escapes for Cyrillic.
  return (
    Object.entries(fields)
      .map(([key, value]) =>
        `${key.replace(/ /g, '\\ ')}=${value}`.replace(
          /[^\x20-\x7e]/g,
          (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'),
        ),
      )
      .join('\n') + '\n'
  );
}

/**
 * Локализует название категории демонстрационной ошибки в JSON категорий Allure.
 * @param content — JSON-текст списка категорий.
 * @returns JSON-текст с локализованным названием категории.
 */
export function localizeChecklistCategories(content) {
  return JSON.stringify(
    JSON.parse(content).map((category) => ({
      ...category,
      name:
        category.name === 'Intentional report demonstration'
          ? 'Пример ошибки в отчете'
          : category.name,
    })),
  );
}
