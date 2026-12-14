const IDENTITY_LABELS = new Set(['automationId', 'checklistCaseId']);

/**
 * Строит идентичность теста из названия, меток сценария и учитываемых параметров для проверки согласованности повторов.
 * @param result — Результат одной попытки Allure.
 * @returns Стабильная JSON-строка идентичности теста.
 */
function getRetryIdentity(result) {
  const labels = (result.labels || [])
    .filter((label) => IDENTITY_LABELS.has(label.name))
    .map((label) => [label.name, label.value])
    .sort(
      ([leftName, leftValue], [rightName, rightValue]) =>
        leftName.localeCompare(rightName) || leftValue.localeCompare(rightValue),
    );
  const parameters = (result.parameters || [])
    .filter((parameter) => !parameter.excluded)
    .map((parameter) => [parameter.name, parameter.value])
    .sort(
      ([leftName, leftValue], [rightName, rightValue]) =>
        leftName.localeCompare(rightName) || leftValue.localeCompare(rightValue),
    );
  return JSON.stringify([result.fullName ?? null, result.testCaseId ?? null, labels, parameters]);
}

/**
 * Оставляет последнюю попытку каждого historyId и отклоняет совпавшие идентификаторы разных сценариев.
 * @param results — Результаты всех попыток; записи без historyId сохраняются отдельно.
 * @returns Последние попытки для учёта статусов чеклиста.
 */
export function selectFinalAttempts(results) {
  const selected = new Map();
  for (const [index, result] of results.entries()) {
    // Missing identifiers must never collapse unrelated or duplicated checklist cases.
    const key = result.historyId || Symbol(index);
    const previous = selected.get(key);
    if (previous && getRetryIdentity(previous) !== getRetryIdentity(result)) {
      throw new Error(
        'Повторные попытки с одним historyId относятся к разным тестам или строкам чеклиста',
      );
    }
    if (
      !previous ||
      (result.start ?? 0) > (previous.start ?? 0) ||
      ((result.start ?? 0) === (previous.start ?? 0) && (result.stop ?? 0) >= (previous.stop ?? 0))
    ) {
      selected.set(key, result);
    }
  }
  return [...selected.values()];
}
