import { test, type Locator, type Page } from '@playwright/test';
import {
  TECHNICIAN_APP_BINARY_DOWNLOAD_METHOD as data,
  type BinaryDownloadMethod,
  type TechnicianAccount,
} from '../testdata/technicianAppBinaryDownloadMethod.js';
import { WebPageObject } from './WebPageObject.js';

type BinaryDownloadMethodFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianAppBinaryDownloadMethodFixtures.js').test>[2]
>[0];

/** Страница "Technician App Information" в сессии одного техника. */
export class TechnicianAppBinaryDownloadMethodPage extends WebPageObject {
  /** Изменили ли Preconditions способ защиты (тогда Cleanup его возвращает). */
  private methodChanged = false;

  /**
   * Связывает страницу кейса с браузерной сессией техника.
   * @param page Браузерная страница сессии техника.
   * @param account Префикс переменных окружения техника.
   */
  constructor(
    readonly page: Page,
    readonly account: TechnicianAccount,
  ) {
    super();
  }

  /**
   * Находит блок "OVERVIEW" страницы Technician App Information.
   * @returns Локатор панели OVERVIEW.
   */
  get overviewPanel(): Locator {
    return this.page
      .locator('app-information app-panel')
      .filter({ has: this.page.locator('app-panel-header', { hasText: data.overviewTitle }) });
  }

  /**
   * Находит значение "Binary file download" в блоке OVERVIEW.
   * @returns Локатор содержимого пары "Binary file download".
   */
  get binaryDownloadValue(): Locator {
    return this.overviewPanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.binaryDownloadLabel }) })
      .locator('app-pair-content');
  }

  /**
   * Находит форму редактирования информации приложения техника.
   * @returns Локатор компонента app-company-edit.
   */
  get editForm(): Locator {
    return this.page.locator('app-company-edit');
  }

  /**
   * Находит переключатель способа защиты скачивания в форме редактирования.
   * @param method Способ защиты из данных кейса.
   * @returns Локатор переключателя.
   */
  getMethodRadio(method: BinaryDownloadMethod): Locator {
    return this.editForm
      .locator('app-radio.method-radio')
      .filter({ hasText: data.methods[method] });
  }

  /**
   * Находит поле формы редактирования по атрибуту name.
   * @param name Значение атрибута name поля.
   * @returns Локатор поля ввода.
   */
  getEditInput(name: 'name' | 'password' | 'protectionCode' | 'confirmationCode'): Locator {
    return this.editForm.locator(`input[name="${name}"]`);
  }

  /**
   * Выполняет вход техником и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.readCredentials(this.account);
    await test.step(`Открыть форму входа [учётная_запись=${this.account}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает страницу Technician App Information и дожидается значения "Binary file download".
   */
  async openAppInformation(): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${data.routes.settings}]`, async () => {
      await this.page.goto(
        new URL(data.routes.settings, data.readCredentials(this.account).baseUrl).href,
        {
          timeout: data.loginTimeoutMs,
        },
      );
    });
    await this.waitFor(this.binaryDownloadValue.filter({ hasText: /\S/ }));
  }

  /**
   * Читает текущее значение "Binary file download".
   * @returns Текст способа защиты без пробелов по краям.
   */
  async readBinaryDownloadMethod(): Promise<string> {
    return test.step(`Прочитать значение поля [поле=${data.binaryDownloadLabel}]`, async () =>
      (await this.binaryDownloadValue.innerText()).trim());
  }

  /**
   * Через 3dot блока OVERVIEW открывает "Edit information" и дожидается загрузки формы.
   */
  async openEditInformation(): Promise<void> {
    await this.click(this.overviewPanel.locator('app-panel-action-bar app-context-menu'));
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: data.editInformationOption }),
    );
    await this.checkUrl(this.page, new RegExp(`${data.routes.settingsEdit}$`));
    await this.waitFor(this.getEditInput('name'));
  }

  /**
   * Нажимает "Save" и дожидается сохранения и возврата на OVERVIEW с выбранным способом.
   * @param method Способ защиты, который должен отобразиться после сохранения.
   */
  async clickSave(method: BinaryDownloadMethod): Promise<void> {
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.saveSettings,
    );
    await this.click(this.editForm.locator('app-button.save-button'));
    const response = await saved;
    if (!response.ok()) {
      throw new Error(`Сохранение вернуло HTTP ${response.status()}`);
    }
    await this.checkUrl(this.page, new RegExp(`${data.routes.settings}$`));
    await this.checkText(this.binaryDownloadValue, data.methods[method]);
  }

  /**
   * Включает "Using download protection code": пароль учётки, код и подтверждение кода.
   */
  async enableProtectionCode(): Promise<void> {
    await this.openEditInformation();
    await this.click(this.getMethodRadio('protectionCode'));
    await this.fill(this.getEditInput('password'), data.readCredentials(this.account).password, {
      sensitive: true,
    });
    await this.fill(this.getEditInput('protectionCode'), data.protectionCode, { sensitive: true });
    await this.fill(this.getEditInput('confirmationCode'), data.protectionCode, {
      sensitive: true,
    });
    await this.clickSave('protectionCode');
  }

  /**
   * Возвращает "Using EZ LYNK account password", подтверждая кодом защиты из Preconditions.
   */
  async enableAccountPassword(): Promise<void> {
    await this.openEditInformation();
    await this.click(this.getMethodRadio('accountPassword'));
    await this.fill(this.getEditInput('protectionCode'), data.protectionCode, { sensitive: true });
    await this.clickSave('accountPassword');
  }

  /**
   * Выполняет Preconditions для сессии техника: вход, стартовая страница Technician App Information
   * и нужный способ защиты (включается, только если сейчас выбран другой).
   * @param method Способ защиты, который техник использует по данным кейса.
   */
  async prepareCase(method: BinaryDownloadMethod): Promise<void> {
    await this.logIn();
    await this.openAppInformation();
    if ((await this.readBinaryDownloadMethod()) === data.methods[method]) return;
    if (method !== 'protectionCode') {
      throw new Error(`У ${this.account} не настроен способ "${data.methods[method]}"`);
    }
    await this.enableProtectionCode();
    this.methodChanged = true;
    await this.openAppInformation();
  }

  /**
   * Выполняет Cleanup: возвращает пароль EZ LYNK, если Preconditions включили код защиты.
   */
  async restoreMethod(): Promise<void> {
    if (!this.methodChanged) return;
    await this.openAppInformation();
    if ((await this.readBinaryDownloadMethod()) !== data.methods.accountPassword) {
      await this.enableAccountPassword();
    }
    this.methodChanged = false;
  }

  /**
   * Сценарий AA-900790-001: "Binary file download" показывает способ защиты каждого техника.
   * @param fixtures Сессии техников A и B и текст последнего ожидаемого результата.
   */
  static async checkBinaryDownloadMethods({
    technicianA,
    technicianB,
    expectedResult,
  }: BinaryDownloadMethodFixtures): Promise<void> {
    // Шаг 1: сессия техника A.
    await technicianA.checkText(
      technicianA.binaryDownloadValue,
      data.methods.accountPassword,
      data.expected.accountPasswordShown,
    );
    // Шаг 2: сессия техника B.
    await technicianB.checkText(
      technicianB.binaryDownloadValue,
      data.methods.protectionCode,
      expectedResult,
    );
  }
}
