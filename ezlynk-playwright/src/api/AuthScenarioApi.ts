import { randomUUID } from 'node:crypto';
import { LoginApiClient, LoginApiError, type LoginCredentials } from './LoginApiClient.js';

export type AnonymousIdentity = LoginCredentials;

/** Подготавливает серверные предусловия для Playwright и запуска нативных сценариев. */
export class AuthScenarioApi {
  /**
   * Создаёт помощник серверных предусловий авторизации.
   * @param login - Клиент API входа.
   */
  constructor(private readonly login: LoginApiClient) {}

  /**
   * Создаёт уникальные учётные данные и проверяет, что сервер отклоняет вход.
   * @returns Учётные данные, не соответствующие активной учётной записи.
   */
  async prepareAnonymousIdentity(): Promise<AnonymousIdentity> {
    const identity = { email: `qa-${randomUUID()}@example.invalid`, password: 'dummy-password' };
    await this.verifyAnonymousIdentity(identity);
    return identity;
  }

  /**
   * Проверяет отказ во входе без выдачи сессионной cookie и с ожидаемой ошибкой.
   * @param identity - Учётные данные, которые сервер должен отклонить.
   * @returns Завершение проверки контракта отказа во входе.
   */
  async verifyAnonymousIdentity(identity: LoginCredentials): Promise<void> {
    const response = await this.login.submit(identity);
    if (response.status() !== 400 || response.headers()['set-cookie']) {
      throw new Error('Anonymous identity must be rejected without issuing a session cookie');
    }
    const error = LoginApiError.parse(await response.json());
    if (
      !/^401\./.test(error.error) ||
      error.message !== 'Please check your email address and password' ||
      error.fieldRef !== ''
    ) {
      throw new Error('Anonymous identity did not receive the credential rejection contract');
    }
  }
}
