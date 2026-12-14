import { test, type Locator } from '@playwright/test';
import { LOGIN_INFO_EMAIL_READ_ONLY as data } from '../testdata/loginInfoEmailReadOnly.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7.js';

type LoginInfoEmailFixtures = Parameters<
  Parameters<typeof import('../testdata/loginInfoEmailReadOnlyFixtures.js').test>[2]
>[0];

/** Страница "Login Information": блок OVERVIEW и поле "Email". */
export class LoginInfoEmailReadOnlyPage extends EcuProfileBinaryDownloadPage {
  /**
   * Находит аватар меню пользователя в правом верхнем углу.
   * @returns Локатор аватара.
   */
  get userMenuToggle(): Locator {
    return this.page.locator('app-user-profile-dropdown .header app-avatar');
  }

  /**
   * Находит пункт "Login info" меню пользователя.
   * @returns Локатор пункта.
   */
  get loginInfoItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu .menu-list-item')
      .filter({ hasText: data.texts.loginInfo });
  }

  /**
   * Находит блок "OVERVIEW" страницы "Login Information".
   * @returns Локатор панели.
   */
  get overviewPanel(): Locator {
    return this.page.locator('app-user-profile app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.texts.overview }),
    });
  }

  /**
   * Находит содержимое пары "Email" блока OVERVIEW.
   * @returns Локатор содержимого пары.
   */
  get emailContent(): Locator {
    return this.overviewPanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.texts.emailKey }) })
      .locator('app-pair-content');
  }

  /**
   * Находит отображаемое значение поля "Email".
   * @returns Локатор значения.
   */
  get emailValue(): Locator {
    return this.emailContent.locator('.user-email');
  }

  /**
   * Находит элементы редактирования (поля ввода) внутри пары "Email".
   * @returns Локатор редактируемых элементов.
   */
  get emailEditors(): Locator {
    return this.emailContent.locator(data.editableSelector);
  }

  /**
   * Preconditions: вход техником A и открытие "Login Information" через меню пользователя → "Login info".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.click(this.userMenuToggle);
    await this.click(this.loginInfoItem);
    await this.checkUrl(this.page, data.routes.loginInfo);
    await this.checkTitle(this.page, data.pageTitle);
    await this.checkText(this.emailValue, data.techEmail);
  }

  /**
   * Шаг 1: пытается заменить значение "Email" — клик по значению, выделение всего и ввод нового адреса.
   */
  async performEmailChangeAttempt(): Promise<void> {
    await this.click(this.emailValue);
    await this.press(this.emailValue, 'ControlOrMeta+A');
    await test.step(`Выполнить ввод с клавиатуры [значение=${data.attemptEmail}]`, () =>
      this.page.keyboard.type(data.attemptEmail));
    await this.press(this.emailValue, 'Enter');
  }

  /**
   * Сценарий AA-900783-001: значение "Email" в блоке OVERVIEW нельзя изменить.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmailNotEditable({
    loginInfoEmailPage: page,
    expectedResult,
  }: LoginInfoEmailFixtures): Promise<void> {
    // Шаг 1: попытка заменить значение поля "Email".
    await page.performEmailChangeAttempt();

    // 1.1: в поле нет элементов редактирования, значение не изменилось.
    await page.checkElementCount(page.emailEditors, 0, data.expected.notEditable);
    await page.checkText(page.emailValue, data.techEmail, expectedResult);
  }
}
