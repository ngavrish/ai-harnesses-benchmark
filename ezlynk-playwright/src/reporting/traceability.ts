import { checklistUrl } from './checklist-metadata.mjs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestInfo } from '@playwright/test';
import { getWebCase, webChecklist } from './web-checklist.mjs';

const catalog = JSON.parse(
  readFileSync(new URL('../../docs/test-cases.json', import.meta.url), 'utf8'),
);
const authManifest = JSON.parse(
  readFileSync(new URL('../../docs/auth/traceability.json', import.meta.url), 'utf8'),
);
const additionalExpectations: Record<string, Record<string, { expected: string }>> = JSON.parse(
  readFileSync(new URL('../testdata/uiExpectedResults.json', import.meta.url), 'utf8'),
);

/**
 * Читает исходное поле ожидаемого результата для финального шага UI-сценария.
 * @param info — Аннотации, файл и название текущего теста.
 * @returns Текст expected / Expected results; для дополнительных сценариев — expected из тестовых данных.
 * @throws Если поле отсутствует или пустое: подставлять придуманное название запрещено.
 */
export function getExpectedResultForTest(
  info: Pick<TestInfo, 'annotations' | 'file' | 'title'>,
): string {
  const caseId = info.annotations.find((annotation) =>
    ['sourceCaseId', 'relatedCaseId'].includes(annotation.type),
  )?.description;
  const file = path
    .relative(fileURLToPath(new URL('../../tests/', import.meta.url)), info.file)
    .split(path.sep)
    .join('/');
  const expected = caseId
    ? (getWebCase(caseId)?.expected ?? catalog.cases[caseId]?.['Expected results'])
    : additionalExpectations[file]?.[info.title]?.expected;
  if (typeof expected !== 'string' || !expected.trim())
    throw new Error(`Не заполнено поле expected для сценария ${caseId ?? info.title}`);
  return expected;
}
export type CoverageRelationship = 'direct' | 'derived';
/**
 * Возвращает ссылку на исходный сценарий из веб-чеклиста или каталога тестов; неизвестный ID вызывает ошибку.
 * @param caseId — Идентификатор исходного сценария.
 * @returns Ссылка на строку чеклиста или раздел каталога.
 */
export function getCaseUrl(caseId: string): string {
  if (getWebCase(caseId)) return getWebCase(caseId)!.url;
  if (!catalog.cases[caseId]) throw new Error(`Отсутствует исходный сценарий для ${caseId}`);
  return `${process.env.CI_PROJECT_URL || 'https://gitlab.example.com/ezlynk_aa_web'}/-/blob/${process.env.CI_COMMIT_SHA || 'main'}/docs/test-cases.md#${caseId.toLowerCase()}`;
}
/**
 * Создаёт статические теги и аннотации исходного сценария, доступные даже при пропуске теста или ошибке фикстуры.
 * @param caseId — Идентификатор исходного сценария.
 * @param relationship — Прямое покрытие или дополнительная связанная проверка.
 * @returns Теги и аннотации Playwright для связи с чеклистом.
 */
export function createCaseMetadata(caseId: string, relationship: CoverageRelationship = 'direct') {
  getCaseUrl(caseId);
  return {
    tag: [`@${caseId}`, `@coverage:${relationship}`],
    annotation: [
      { type: relationship === 'direct' ? 'sourceCaseId' : 'relatedCaseId', description: caseId },
      { type: 'allure.label.checklistCaseId', description: caseId },
      { type: 'allure.label.coverageRelationship', description: relationship },
      { type: 'tms', description: caseId },
      {
        type: 'description',
        description: getWebCase(caseId)
          ? `${getWebCase(caseId)!.title}\nОжидается: ${getWebCase(caseId)!.expected}\n${getWebCase(caseId)!.url}`
          : `${caseId}: ${catalog.cases[caseId].Title}\nCoverage: ${relationship}. See the attached source case for scope and checkpoints.\nChecklist: ${checklistUrl}`,
      },
    ],
  };
}
/**
 * Создаёт теги и аннотации теста по манифесту; демонстрационный тест исключает из покрытия.
 * @param id — Идентификатор автоматизированной проверки.
 * @returns Теги и аннотации для объявляемого теста.
 */
export function createTestMetadata(id: string) {
  const entry = authManifest.tests.find((item: { id: string }) => item.id === id);
  if (!entry) throw new Error(`Отсутствует связь с чеклистом для ${id}`);
  if (entry.demonstration)
    return {
      tag: ['@demonstration', `@${id}`],
      annotation: [
        { type: 'allure.label.automationId', description: id },
        {
          type: 'description',
          description: 'Искусственное падение; не является покрытием чеклиста.',
        },
      ],
    };
  const details = createCaseMetadata(
    entry.caseId,
    entry.relationship === 'direct' || entry.relationship === 'exact' ? 'direct' : 'derived',
  );
  if (!details.tag.includes(`@${id}`)) details.tag.push(`@${id}`);
  details.annotation.push({ type: 'allure.label.automationId', description: id });
  return details;
}
/**
 * Собирает исходные данные чеклиста и связь с автоматизированным тестом для вложения в отчёт.
 * @param caseId — Идентификатор исходного сценария.
 * @param automationId — Необязательный идентификатор автоматизированной проверки.
 * @returns Источник, описание сценария и сведения о покрытии.
 */
export function collectTraceabilityEvidence(caseId: string, automationId?: string) {
  if (getWebCase(caseId))
    return {
      source: webChecklist.source,
      checklist: getWebCase(caseId),
      mapping: { automationId, relationship: 'direct' },
    };
  getCaseUrl(caseId);
  return {
    source: catalog.source,
    checklist: catalog.cases[caseId],
    mapping: automationId
      ? authManifest.tests.find((item: { id: string }) => item.id === automationId)
      : undefined,
  };
}
export const allureLinks = { tms: { urlTemplate: getCaseUrl, nameTemplate: '%s' } };

export { formatChecklistTitle, getTestTitle } from './checklist-metadata.mjs';
