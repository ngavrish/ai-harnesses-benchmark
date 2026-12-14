import type { APIRequestContext } from '@playwright/test';
import { z } from 'zod';
const address = z.object({ Address: z.string() });
const message = z.object({
  ID: z.string(),
  Subject: z.string(),
  To: z.array(address),
  HTML: z.string(),
  Text: z.string(),
});
export type InboxMessage = z.infer<typeof message>;

/** Читает и удаляет через Mailpit v1 только письма сгенерированного получателя текущего сценария. */
export class MailpitInbox {
  /**
   * Создаёт почтовый ящик и проверяет принадлежность адреса тестовому сценарию.
   * @param request - HTTP-контекст для запросов к Mailpit.
   * @param baseUrl - Базовый адрес Mailpit.
   * @param recipient - Уникальный адрес получателя, созданного для сценария.
   */
  constructor(
    private readonly request: APIRequestContext,
    private readonly baseUrl: string,
    readonly recipient: string,
  ) {
    if (!/^aa-\d{6}-\d{3}-[a-f0-9-]+@[a-z0-9.-]+$/i.test(recipient))
      throw new Error('Inbox recipient must be case-owned');
  }

  /**
   * Загружает полные письма текущего получателя и проверяет адреса назначения.
   * @returns Письма, адресованные только текущей тестовой учётной записи.
   */
  async getMessages(): Promise<InboxMessage[]> {
    const response = await this.request.get(new URL('/api/v1/search', this.baseUrl).href, {
      params: { query: `to:${this.recipient}`, limit: '100' },
    });
    if (!response.ok()) throw new Error(`Mailbox search failed: ${response.status()}`);
    const data = z
      .object({ messages: z.array(z.object({ ID: z.string() })), total: z.number() })
      .parse(await response.json());
    if (data.total > 100) throw new Error('Case inbox unexpectedly exceeds 100 messages');
    const messages: InboxMessage[] = [];
    for (const item of data.messages) {
      const detail = await this.request.get(
        new URL(`/api/v1/message/${encodeURIComponent(item.ID)}`, this.baseUrl).href,
      );
      if (!detail.ok()) throw new Error('Mailbox message fetch failed');
      const parsed = message.parse(await detail.json());
      if (parsed.To.some((to) => to.Address.toLowerCase() === this.recipient.toLowerCase()))
        messages.push(parsed);
    }
    return messages;
  }

  /**
   * Ожидает новое письмо подтверждения, исключая ранее полученные сообщения.
   * @param previousIds - Идентификаторы писем, которые не считаются новыми.
   * @param timeoutMs - Предельное время ожидания в миллисекундах.
   * @returns Новое письмо с темой подтверждения входа.
   */
  async waitForConfirmation(previousIds: string[] = [], timeoutMs = 30_000): Promise<InboxMessage> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = (await this.getMessages()).find(
        (m) => m.Subject === 'Confirm your EZ LYNK login' && !previousIds.includes(m.ID),
      );
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error('Case-owned confirmation email was not delivered');
  }

  /**
   * Удаляет письма текущего получателя и проверяет, что его ящик пуст.
   * @returns Завершение удаления и проверки почтового ящика.
   */
  async clear() {
    const ids = (await this.getMessages()).map((m) => m.ID);
    if (ids.length) {
      const response = await this.request.delete(new URL('/api/v1/messages', this.baseUrl).href, {
        data: { IDs: ids },
      });
      if (!response.ok()) throw new Error('Case-owned mailbox cleanup failed');
    }
    if ((await this.getMessages()).length) throw new Error('Case-owned messages remain after cleanup');
  }
}
