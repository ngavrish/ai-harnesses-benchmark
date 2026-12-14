import { test, type Locator, type Page } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w7.js';
import { EMPLOYEE_SHOW_NOT_ACTIVE as data } from '../testdata/employeeShowNotActive.w7.js';
import { WebPageObject } from './WebPageObject.w7-1.js';

/**
 * Страница "Complete registration" по ссылке письма-приглашения: эмплои задаёт пароль TEST_PASSWORD,
 * нажимает "Proceed" и принимает Terms of Use и Privacy Policy (только через UI, без сессии техника).
 */
export class EmployeeInviteAcceptancePage extends WebPageObject {
  /**
   * Связывает страницу с браузерной страницей эмплои в отдельном профиле браузера.
   * @param page Браузерная страница эмплои.
   * @param baseUrl Адрес стенда (WEB_BASE_URL).
   */
  constructor(
    readonly page: Page,
    private readonly baseUrl: string,
  ) {
    super();
  }

  /**
   * Находит поле Email страницы завершения регистрации эмплои.
   * @returns Локатор поля.
   */
  get inviteEmailInput(): Locator {
    return this.page.locator('input[formcontrolname="email"]');
  }

  /**
   * Находит поле пароля страницы завершения регистрации по атрибуту name.
   * @param name Имя поля password или confirmPassword.
   * @returns Локатор поля.
   */
  getPasswordField(name: 'password' | 'confirmPassword'): Locator {
    return this.page.locator(`input[name="${name}"]`);
  }

  /**
   * Находит первое поле пароля страницы завершения регистрации эмплои.
   * @returns Локатор поля.
   */
  get invitePasswordInput(): Locator {
    return this.page.locator('input[type="password"]').first();
  }

  /**
   * Находит кнопку "Proceed".
   * @returns Локатор кнопки.
   */
  get proceedButton(): Locator {
    return this.page.locator('app-button').filter({ hasText: /^\s*Proceed\s*$/ });
  }

  /**
   * Находит видимую и доступную кнопку "Accept" юридического документа.
   * @returns Локатор кнопки.
   */
  get acceptButton(): Locator {
    return this.page.locator('app-button.accept-button:visible:not(.disabled)');
  }

  /**
   * Находит видимый контейнер юридического документа.
   * @returns Локатор контейнера.
   */
  get legalDocumentContent(): Locator {
    return this.page.locator('app-legal-document-content:visible');
  }

  /**
   * Находит iframe документа, которому приложение уже назначило минимальную высоту.
   * @returns Локатор отрисованного iframe.
   */
  get renderedLegalDocumentFrame(): Locator {
    return this.legalDocumentContent.locator('iframe[style*="min-height"]');
  }

  /**
   * Находит заголовок окна Privacy Policy.
   * @returns Локатор заголовка.
   */
  get privacyTitle(): Locator {
    return this.page.getByText(data.inviteAcceptance.privacy, { exact: false }).first();
  }

  /**
   * Находит сообщение об успешной регистрации эмплои ("You've successfully completed the registration").
   * @returns Локатор сообщения.
   */
  get inviteCompletedMessage(): Locator {
    return this.page.getByText(data.inviteAcceptance.completed).first();
  }

  /**
   * Достаёт из HTML письма-приглашения адрес ссылки "Complete registration".
   * @param message Письмо-приглашение.
   * @returns Адрес ссылки.
   */
  readInviteUrl(message: MailMessage): string {
    const texts: string[] = [];
    for (const match of message.html.matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const href = (match[2] ?? '').replace(/&amp;/g, '&');
      const text = (match[3] ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .trim();
      texts.push(text);
      if (data.inviteAcceptance.button.test(text) && URL.canParse(href, this.baseUrl))
        return new URL(href, this.baseUrl).href;
    }
    throw new Error(
      `В письме-приглашении нет ссылки "Complete registration" (${texts.join(' | ')})`,
    );
  }

  /**
   * Ждёт задержку app-button от начала документа: клик раньше 300 мс после загрузки теряется.
   */
  async waitForClickDelay(): Promise<void> {
    const ms = data.inviteAcceptance.buttonClickDelayMs;
    await test.step(`Дождаться задержки кнопки [мс=${ms}]`, async () => {
      await this.page.waitForFunction((delay) => performance.now() >= delay, ms);
    });
  }

  /** Прокручивает открытый юридический документ до конца и нажимает ставшую доступной "Accept". */
  async confirmLegalDocument(): Promise<void> {
    await this.waitFor(this.renderedLegalDocumentFrame);
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
  }

  /**
   * Открывает ссылку письма без сессии, задаёт пароль TEST_PASSWORD, нажимает "Proceed" и принимает
   * показанные стендом Terms of Use и Privacy Policy, пока не появится сообщение об успешной регистрации.
   * @param url Адрес ссылки "Complete registration".
   * @param employeeEmail Адрес эмплои кейса.
   */
  async confirmInvite(url: string, employeeEmail: string): Promise<void> {
    await this.page.context().clearCookies();
    await this.goto(this.page, url, { sensitive: true });
    await this.waitFor(this.invitePasswordInput);
    await this.checkValue(this.inviteEmailInput, employeeEmail);
    const password = data.readEnv('TEST_PASSWORD');
    await this.fill(this.getPasswordField('password'), password, { sensitive: true });
    await this.fill(this.getPasswordField('confirmPassword'), password, { sensitive: true });
    await this.waitForClickDelay();
    await this.click(this.proceedButton);
    for (const next of [this.renderedLegalDocumentFrame, this.privacyTitle]) {
      await this.inviteCompletedMessage
        .or(next)
        .first()
        .waitFor({ timeout: data.inviteAcceptance.pageLoadTimeoutMs });
      if (await this.inviteCompletedMessage.isVisible()) return;
      await this.confirmLegalDocument();
    }
    await this.waitFor(this.inviteCompletedMessage);
  }
}
