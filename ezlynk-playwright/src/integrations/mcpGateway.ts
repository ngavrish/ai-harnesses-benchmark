import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { ToolGateway } from './types.js';

/** Выполняет вызовы инструментов через одно авторизованное соединение MCP. */
export class McpHttpGateway implements ToolGateway {
  /**
   * Сохраняет подключённый MCP-клиент; его можно закрыть прямым вызовом client.close().
   * @param client - Подключённый клиент MCP.
   */
  private constructor(readonly client: Client) {}

  /**
   * Открывает HTTP-соединение MCP и закрывает клиент при ошибке подключения.
   * @param endpoint - Адрес HTTP-сервера MCP.
   * @param bearerToken - Необязательный токен авторизации Bearer.
   * @returns Подключённый шлюз для вызова инструментов.
   */
  static async connect(endpoint: string, bearerToken?: string): Promise<McpHttpGateway> {
    const client = new Client({ name: 'ezlynk-aa-web', version: '0.1.0' });
    const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: bearerToken
        ? { headers: { Authorization: `Bearer ${bearerToken}` } }
        : undefined,
    });
    try {
      await client.connect(transport);
      return new McpHttpGateway(client);
    } catch (error) {
      await client.close().catch(() => undefined);
      throw error;
    }
  }

  /**
   * Вызывает инструмент MCP и преобразует его ошибочный результат в исключение.
   * @param request - Имя инструмента и объект его аргументов.
   * @returns Успешный результат вызова инструмента MCP.
   */
  async callTool(request: { name: string; arguments: Record<string, unknown> }): Promise<unknown> {
    const result = await this.client.callTool(request);
    if (result.isError) {
      const message = result.content
        ?.filter((item) => item.type === 'text')
        .map((item) => item.text)
        .join('; ');
      throw new Error(`MCP tool ${request.name} failed: ${message || 'unknown error'}`);
    }
    return result;
  }
}
