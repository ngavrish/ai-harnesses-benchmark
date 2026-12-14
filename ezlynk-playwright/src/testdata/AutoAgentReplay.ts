// Scenario-level mock. Operation names and payloads are not a device wire protocol.
export type ReplayStep = {
  operation: string;
  outcome: { kind: 'reply'; payload: unknown } | { kind: 'timeout' | 'disconnect' };
};

export class AutoAgentReplay {
  private cursor = 0;
  private readonly steps: ReplayStep[];

  /**
   * Копирует последовательность ответов имитатора, чтобы вызывающий код не мог изменить сценарий после создания.
   * @param steps — Ожидаемые операции и результаты в порядке выполнения.
   */
  constructor(steps: ReplayStep[]) {
    this.steps = structuredClone(steps);
  }

  /**
   * Потребляет следующий шаг имитатора и проверяет имя операции; моделируемые тайм-аут и разрыв соединения вызывают ошибку.
   * @param operation — Имя запрашиваемой операции.
   * @returns Независимая копия ответа текущего шага.
   */
  async request(operation: string): Promise<unknown> {
    const step = this.steps[this.cursor];
    if (!step || step.operation !== operation) {
      throw new Error(`Unexpected operation at step ${this.cursor}: ${operation}`);
    }
    this.cursor++;
    if (step.outcome.kind !== 'reply') throw new Error(`Mock ${step.outcome.kind}`);
    return structuredClone(step.outcome.payload);
  }

  /**
   * Проверяет, что сценарий потребил все заданные шаги имитатора; иначе выбрасывает ошибку.
   */
  assertComplete(): void {
    if (this.cursor !== this.steps.length) throw new Error('Unconsumed mock steps');
  }
}
