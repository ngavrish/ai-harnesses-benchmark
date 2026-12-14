/**
 * Выполняет все операции очистки даже после ошибок и затем объединяет ошибки в AggregateError.
 * @param operations — Асинхронные операции в порядке очистки.
 */
export async function cleanUpAll(operations: Array<() => Promise<unknown>>): Promise<void> {
  const errors: unknown[] = [];
  for (const operation of operations) {
    try {
      await operation();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, 'Test teardown failed');
}
