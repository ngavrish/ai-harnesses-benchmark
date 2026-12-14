import { randomBytes, randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { AccountApiClient } from './AccountApiClient.js';
import { AuthScenarioApi } from './AuthScenarioApi.js';
import { LoginApiClient } from './LoginApiClient.js';
import { MailpitInbox, type InboxMessage } from './MailpitInbox.js';

/**
 * Находит ссылку подтверждения и проверяет, что она ведёт на настроенный QA-адрес.
 * @param message - Письмо подтверждения с HTML-содержимым.
 * @param origin - Допустимый базовый адрес приложения.
 * @returns Абсолютный адрес подтверждения email.
 */
export function getConfirmationUrl(message: InboxMessage, origin: string): string {
  for (const match of message.HTML.matchAll(
    /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
  )) {
    if (!/confirm\s+login/i.test(match[3]!.replace(/<[^>]*>/g, ' '))) continue;
    const url = new URL(match[2]!.replace(/&amp;/g, '&'), origin);
    if (
      url.origin !== new URL(origin).origin ||
      url.pathname.toLowerCase() !== '/account/confirmemail'
    ) {
      throw new Error('Confirmation link does not target the configured QA origin');
    }
    return url.href;
  }
  throw new Error('Confirmation email lacks a Confirm login link');
}

/** Управляет уникальной учётной записью сценария и проверяет её логическое удаление. */
export class OwnedLogin {
  readonly email: string;
  readonly password = randomBytes(24).toString('base64url');
  readonly inbox: MailpitInbox;
  private accountCleanupEnabled = false;

  /**
   * Создаёт уникальные email, пароль и почтовый ящик сценария.
   * @param caseId - Идентификатор сценария, которому принадлежит учётная запись.
   * @param request - HTTP-контекст запросов к приложению.
   * @param mailboxRequest - HTTP-контекст запросов к Mailpit.
   * @param origin - Базовый адрес приложения.
   * @param mailboxUrl - Базовый адрес Mailpit.
   * @param domain - Домен создаваемого адреса электронной почты.
   */
  constructor(
    readonly caseId: string,
    private readonly request: APIRequestContext,
    mailboxRequest: APIRequestContext,
    private readonly origin: string,
    mailboxUrl: string,
    domain: string,
  ) {
    if (!/^AA-\d{6}-\d{3}$/.test(caseId) || !/^[a-z0-9.-]+$/i.test(domain))
      throw new Error('Invalid case-owned identity configuration');
    this.email = `${caseId.toLowerCase()}-${randomUUID()}@${domain}`;
    this.inbox = new MailpitInbox(mailboxRequest, mailboxUrl, this.email);
  }

  /**
   * Включает удаление учётной записи при завершении фикстуры после попытки регистрации.
   */
  enableAccountCleanup() {
    this.accountCleanupEnabled = true;
  }

  /**
   * Включает очистку и регистрирует принадлежащую сценарию учётную запись.
   * @returns Завершение регистрации с успешным HTTP-ответом.
   */
  async register() {
    this.enableAccountCleanup();
    const response = await new AccountApiClient(this.request, this.origin).register(
      this.email,
      this.password,
    );
    if (!response.ok()) throw new Error(`Case-owned registration failed (${response.status()})`);
  }

  /**
   * Подтверждает email из письма и проверяет возможность входа.
   * @returns Завершение подтверждения и проверки авторизации.
   */
  async confirm() {
    const message = await this.inbox.waitForConfirmation();
    const response = await new AccountApiClient(this.request, this.origin).confirmEmail(
      getConfirmationUrl(message, this.origin),
      this.email,
    );
    if (!response.ok()) {
      throw new Error('Case-owned confirmation request failed');
    }
    const login = await new LoginApiClient(this.request, this.origin).submit(this);
    if (!login.ok()) throw new Error('Case-owned confirmation did not activate the login');
  }

  /**
   * Удаляет созданную учётную запись, проверяет отказ во входе и очищает письма.
   * @returns Завершение очистки; без включённого удаления очищает только почтовый ящик.
   */
  async dispose() {
    if (!this.accountCleanupEnabled) {
      await this.inbox.clear();
      return;
    }
    let response = await new LoginApiClient(this.request, this.origin).submit({
      email: this.email,
      password: this.password,
    });
    if (!response.ok()) {
      await this.confirm();
      response = await new LoginApiClient(this.request, this.origin).submit({
        email: this.email,
        password: this.password,
      });
    }
    if (!response.ok())
      throw new Error(`Cannot authenticate case-owned identity for cleanup: ${this.caseId}`);
    const api = new AccountApiClient(this.request, this.origin);
    const verified = await api.verifyPassword(this.password);
    if (!verified.ok()) throw new Error(`Cleanup password verification failed: ${this.caseId}`);
    const verification = await verified.json();
    if (verification.result !== true)
      throw new Error(`Cleanup password was rejected: ${this.caseId}`);
    if (!(await api.deleteUser()).ok())
      throw new Error(`Case-owned login deletion failed: ${this.caseId}`);
    await new AuthScenarioApi(
      new LoginApiClient(this.request, this.origin),
    ).verifyAnonymousIdentity(this);
    await this.inbox.clear();
  }
}
