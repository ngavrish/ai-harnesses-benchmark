import { z } from 'zod';

/** Выполняет API-запросы сквозных сценариев и проверяет ответы по схеме. */
export class ApiClient {
  /**
   * Настраивает адрес, авторизацию и транспорт API-клиента.
   * @param baseUrl - Базовый адрес API.
   * @param token - Необязательный токен Bearer.
   * @param http - Реализация fetch для отправки запросов.
   */
  constructor(
    private readonly baseUrl: string,
    private readonly token?: string,
    private readonly http: typeof fetch = fetch,
  ) {}

  /**
   * Выполняет GET с тайм-аутом и проверяет JSON-ответ по переданной схеме.
   * @param path - Путь API относительно базового адреса.
   * @param schema - Схема Zod для проверки и преобразования ответа.
   * @returns Проверенное значение ответа с типом, выведенным из схемы.
   */
  async get<Schema extends z.ZodType>(path: string, schema: Schema): Promise<z.infer<Schema>> {
    const url = new URL(path, this.baseUrl);
    const headers: Record<string, string> = this.token
      ? { Authorization: `Bearer ${this.token}` }
      : {};
    const response = await this.http(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`API GET ${url.pathname} returned ${response.status}`);
    return schema.parse(await response.json());
  }
}

export const JsonObject = z.record(z.string(), z.unknown());
