import { readFileSync } from 'node:fs';
export const webChecklist = JSON.parse(
  readFileSync(new URL('../../docs/web-checklist.json', import.meta.url), 'utf8'),
);
/**
 * Ищет сценарий в сохранённом веб-чеклисте по исходному идентификатору.
 * @param id — Идентификатор сценария чеклиста.
 * @returns Запись сценария или undefined, если ID отсутствует.
 */
export function getWebCase(id) {
  return webChecklist.tests.find((test) => test.caseId === id);
}
