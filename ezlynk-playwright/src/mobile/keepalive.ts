export interface KeepaliveScheduler {
  /**
   * Планирует периодическое выполнение проверки доступности сессии.
   * @param intervalMs - Интервал между проверками в миллисекундах.
   * @param tick - Проверка сессии; может пропустить запуск, вернув undefined.
   * @returns Функцию отмены расписания.
   */
  scheduleEvery(intervalMs: number, tick: () => Promise<void> | undefined): () => void;
}

const systemScheduler: KeepaliveScheduler = {
  /**
   * Запускает системный таймер, который не удерживает процесс Node.js.
   * @param intervalMs - Интервал вызова проверки в миллисекундах.
   * @param tick - Вызываемая по таймеру проверка сессии.
   * @returns Функцию остановки таймера.
   */
  scheduleEvery(intervalMs, tick) {
    const timer = setInterval(tick, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  },
};

/** Поддерживает одну сессию Appium активной во время веб-сценариев и API-запросов. */
export class MobileKeepalive {
  private cancelTimer?: () => void;
  private inFlight?: Promise<void>;
  private failure?: unknown;

  /**
   * Настраивает периодическую проверку сессии и проверяет допустимость интервала.
   * @param ping - Асинхронная операция обращения к мобильной сессии.
   * @param intervalMs - Положительный интервал проверок в миллисекундах.
   * @param scheduler - Планировщик периодических вызовов.
   */
  constructor(
    private readonly ping: () => Promise<unknown>,
    private readonly intervalMs: number,
    private readonly scheduler: KeepaliveScheduler = systemScheduler,
  ) {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
      throw new Error('Keepalive interval must be positive');
    }
  }

  /**
   * Запускает проверки без наложения запросов и запоминает первую ошибку сессии.
   */
  start(): void {
    if (this.cancelTimer) throw new Error('Keepalive is already running');
    this.cancelTimer = this.scheduler.scheduleEvery(this.intervalMs, () => {
      if (this.inFlight || this.failure) return;
      this.inFlight = Promise.resolve()
        .then(() => this.ping())
        .then(() => undefined)
        .catch((error: unknown) => {
          this.failure = error;
        })
        .finally(() => {
          this.inFlight = undefined;
        });
      return this.inFlight;
    });
  }

  /**
   * Останавливает таймер, дожидается текущего запроса и сообщает сохранённую ошибку.
   * @returns Завершение остановки всех проверок сессии.
   */
  async stop(): Promise<void> {
    this.cancelTimer?.();
    this.cancelTimer = undefined;
    await this.inFlight;
    if (this.failure)
      throw new Error('Appium session failed during web/API steps', { cause: this.failure });
  }
}

/**
 * Выполняет сценарий с поддержанием сессии Appium и собирает ошибки сценария и сессии.
 * @param ping - Операция обращения к мобильной сессии.
 * @param intervalMs - Интервал проверок сессии в миллисекундах.
 * @param body - Основной асинхронный сценарий.
 * @param scheduler - Планировщик проверок сессии.
 * @returns Результат основного сценария после остановки проверок.
 */
export async function runWithMobileKeepalive<T>(
  ping: () => Promise<unknown>,
  intervalMs: number,
  body: () => Promise<T>,
  scheduler: KeepaliveScheduler = systemScheduler,
): Promise<T> {
  const keepalive = new MobileKeepalive(ping, intervalMs, scheduler);
  keepalive.start();
  let value: T | undefined;
  let bodyError: unknown;
  try {
    value = await body();
  } catch (error) {
    bodyError = error;
  }
  let keepaliveError: unknown;
  try {
    await keepalive.stop();
  } catch (error) {
    keepaliveError = error;
  }
  if (bodyError && keepaliveError) throw new AggregateError([bodyError, keepaliveError]);
  if (bodyError) throw bodyError;
  if (keepaliveError) throw keepaliveError;
  return value as T;
}
