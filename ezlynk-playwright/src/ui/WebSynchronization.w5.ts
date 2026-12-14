import type { Locator } from '@playwright/test';
import { loadUiConfig, type UiConfig } from '../config/ui.js';

export class MethodTimeoutError extends Error {}

/** Three synchronization primitives; retries are only for replay-safe operations. */
export class WebSynchronization {
  /**
   * Сохраняет тайм-ауты и число допустимых повторов UI-проверок.
   * @param config — Настройки времени ожидания и повторов.
   */
  constructor(private readonly config: UiConfig = loadUiConfig()) {}

  /**
   * Ожидает заданного состояния локатора в пределах тайм-аута проверки.
   * @param locator — Локатор ожидаемого элемента.
   * @param state — Требуемое состояние элемента в DOM.
   */
  async waitForElement(
    locator: Locator,
    state: 'visible' | 'hidden' | 'attached' | 'detached' = 'visible',
  ): Promise<void> {
    await locator.waitFor({ state, timeout: this.config.expectTimeoutMs });
  }

  /**
   * Запускает операцию один раз и ограничивает её время; операция после тайм-аута не повторяется.
   * @param operation — Асинхронная операция, результат которой ожидается.
   * @returns Результат завершившейся операции.
   */
  async waitForValue<T>(operation: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new MethodTimeoutError('Метод не завершился за отведённое время')),
        this.config.methodTimeoutMs,
      );
    });
    try {
      return await Promise.race([Promise.resolve().then(operation), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Повторяет только завершившиеся ошибки или неприемлемые результаты; тайм-аут выполняющейся операции не повторяет.
   * @param operation — Безопасная для повторного выполнения операция.
   * @param accepts — Предикат допустимого результата.
   * @returns Первый допустимый результат операции.
   */
  async retry<T>(operation: () => Promise<T>, accepts: (value: T) => boolean): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        const value = await this.waitForValue(operation);
        if (!accepts(value)) throw new Error('Метод вернул значение, не соответствующее ожиданию');
        return value;
      } catch (error) {
        if (error instanceof MethodTimeoutError || attempt >= this.config.stepRetries) throw error;
      }
    }
  }
}
