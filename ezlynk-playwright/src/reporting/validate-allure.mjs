import { selectFinalAttempts } from './final-attempts.mjs';
import { getWebCase, webChecklist } from './web-checklist.mjs';
import { applyChecklistMetadata } from './checklist-metadata.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Проверяет результаты Allure на наличие исходных сценариев, корректных меток и уникальность строк чеклиста после учёта повторов.
 * @param input — Каталог результатов Allure.
 * @returns Источник чеклиста и сводка проверенных результатов.
 */
export async function validateAllureResults(input) {
  const catalog = JSON.parse(
    await fs.readFile(new URL('../../docs/test-cases.json', import.meta.url), 'utf8'),
  );
  const files = (await fs.readdir(input)).filter((file) => file.endsWith('-result.json'));
  if (!files.length) throw new Error('Нет результатов тестов для отчёта Allure');
  const summary = [];
  const seenRows = new Set();
  const results = await Promise.all(
    files.map(async (file) => JSON.parse(await fs.readFile(path.join(input, file), 'utf8'))),
  );
  const finalResults = new Set(selectFinalAttempts(results));
  // Every attempt is published to Allure, so every attempt must retain valid traceability.
  for (const result of results) {
    const labels = result.labels || [];
    const caseId = labels.find((label) => label.name === 'checklistCaseId')?.value;
    const relationship = labels.find((label) => label.name === 'coverageRelationship')?.value;
    const automationId = labels.find((label) => label.name === 'automationId')?.value;
    if (automationId?.startsWith('WEB-')) {
      if (automationId === 'WEB-DEMO') {
        if (caseId) throw new Error('Демонстрационная ошибка не должна учитываться в покрытии');
      } else {
        const entry = webChecklist.tests.find((test) => test.id === automationId);
        if (!entry || entry.caseId !== caseId)
          throw new Error(`Нет точной строки чеклиста для ${automationId}`);
      }
    }
    if (caseId) {
      if (!catalog.cases[caseId] && !getWebCase(caseId))
        throw new Error(`Неизвестный сценарий чеклиста ${caseId}`);
      if (!labels.some((label) => label.name === 'tag' && label.value === caseId))
        throw new Error(`Отсутствует тег сценария Allure: ${caseId}`);
      if (!['direct', 'derived'].includes(relationship))
        throw new Error(`Не указан тип покрытия: ${caseId}`);
      if (
        !result.links?.some(
          (link) =>
            link.type === 'tms' &&
            link.name === caseId &&
            (getWebCase(caseId)
              ? link.url === getWebCase(caseId).url
              : link.url.endsWith(`/docs/test-cases.md#${caseId.toLowerCase()}`)),
        )
      ) {
        throw new Error(`Отсутствует ссылка на сценарий чеклиста: ${caseId}`);
      }
    }
    if (getWebCase(caseId) && relationship !== 'direct')
      throw new Error(`Нарушено соответствие 1:1 для ${caseId}`);
    if (!finalResults.has(result)) continue;
    if (getWebCase(caseId)) {
      if (seenRows.has(caseId)) throw new Error(`Нарушено соответствие 1:1 для ${caseId}`);
      seenRows.add(caseId);
    }
    applyChecklistMetadata(result);
    summary.push({
      name: result.name,
      status: result.status,
      caseId: caseId || null,
      relationship: relationship || 'unmapped',
    });
  }
  return {
    source: summary.some((test) => getWebCase(test.caseId)) ? webChecklist.source : catalog.source,
    tests: summary,
  };
}
