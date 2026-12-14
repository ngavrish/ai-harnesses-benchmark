import { test, type Locator, type Page } from '@playwright/test';
import { TECHNICIAN_APP_EDIT_EXIT as data } from '../testdata/technicianAppEditExit.js';
import { WebPageObject } from './WebPageObject.js';

type EditExitFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianAppEditExitFixtures.js').test>[2]
>[0];

/** Страница "Technician App Information" и её страница "Edit information": выход без сохранения. */
export class TechnicianAppEditExitPage extends WebPageObject {
  /** Значение "Name displayed" до шагов кейса; undefined — Preconditions не выполнены. */
  originalName: string | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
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
   * Находит кнопку 3dot в блоке OVERVIEW.
   * @returns Локатор контекстного меню блока OVERVIEW.
   */
  get overviewMenuButton(): Locator {
    return this.overviewPanel.locator('app-panel-action-bar app-context-menu');
  }

  /**
   * Находит значение "Name displayed" в блоке OVERVIEW.
   * @returns Локатор значения пары "Name displayed".
   */
  get nameValue(): Locator {
    return this.overviewPanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.nameLabel }) })
      .locator('app-pair-content');
  }

  /**
   * Находит пункт "Edit information" открытого дропдауна.
   * @returns Локатор пункта меню.
   */
  get editInformationOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: data.editInformationOption });
  }

  /**
   * Находит страницу редактирования информации приложения техника.
   * @returns Локатор компонента app-company-edit.
   */
  get editForm(): Locator {
    return this.page.locator('app-company-edit');
  }

  /**
   * Находит поле "Name displayed" страницы редактирования (появляется после загрузки данных).
   * @returns Локатор поля ввода имени.
   */
  get nameInput(): Locator {
    return this.editForm.locator('input[name="name"]');
  }

  /**
   * Находит кнопку "Save" страницы редактирования.
   * @returns Локатор кнопки сохранения.
   */
  get saveButton(): Locator {
    return this.editForm.locator('app-button.save-button');
  }

  /**
   * Находит ссылку "Technician App Information" в навигации над формой редактирования.
   * @returns Локатор ссылки хлебных крошек.
   */
  get breadcrumbLink(): Locator {
    return this.editForm.locator('app-breadcrumbs a').filter({ hasText: data.breadcrumbLink });
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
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
      // После "Access now" страница перезагружается на "/" и только потом уходит в /wp/…;
      // событие load у промежуточной "/" может не наступить, поэтому ждём лишь смену адреса.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает страницу Technician App Information и дожидается значения "Name displayed".
   */
  async openAppInformation(): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${data.routes.settings}]`, async () => {
      await this.page.goto(new URL(data.routes.settings, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.overviewMenuButton);
    await this.waitFor(this.nameValue);
  }

  /**
   * Читает значение "Name displayed" из блока OVERVIEW.
   * @returns Отображаемое имя без пробелов по краям.
   */
  async readDisplayedName(): Promise<string> {
    return test.step(`Прочитать значение поля [поле=${data.nameLabel}]`, async () =>
      (await this.nameValue.innerText()).trim());
  }

  /**
   * Дожидается загруженной страницы редактирования с полем "Name displayed".
   */
  async waitForEditPage(): Promise<void> {
    await test.step(`Дождаться страницы редактирования [путь=${data.routes.settingsEdit}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.settingsEdit}$`), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.nameInput);
  }

  /**
   * Выполняет Preconditions: вход техником A, страница "Technician App Information" и фиксация
   * исходного значения "Name displayed".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAppInformation();
    this.originalName = await this.readDisplayedName();
  }

  /**
   * Cleanup (страховка): если стенд всё же сохранил значение кейса, возвращает исходное имя общей
   * учётки TECH_A. Иначе ничего не меняет — по кейсу очистка не требуется.
   */
  async restoreOriginalName(): Promise<void> {
    const original = this.originalName;
    if (original === undefined || original === data.newName) return;
    await this.openAppInformation();
    if ((await this.readDisplayedName()) !== data.newName) return;
    await this.click(this.overviewMenuButton);
    await this.click(this.editInformationOption);
    await this.waitForEditPage();
    await this.fill(this.nameInput, original);
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.saveSettings,
    );
    await this.click(this.saveButton);
    const response = await saved;
    if (!response.ok()) throw new Error(`Сохранение вернуло HTTP ${response.status()}`);
  }

  /**
   * Сценарий AA-900788-001: выход со страницы "Edit information" по ссылке "Technician App
   * Information" без сохранения оставляет исходное значение "Name displayed".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEditExitKeepsName({
    editExitPage: page,
    expectedResult,
  }: EditExitFixtures): Promise<void> {
    const original = page.originalName;
    if (original === undefined) throw new Error('Исходное значение "Name displayed" не прочитано');
    // Шаг 1: 3dot в блоке OVERVIEW.
    await page.click(page.overviewMenuButton);
    await page.checkVisibility(page.editInformationOption, data.expected.dropdownOpened);
    // Шаг 2: Edit information.
    await page.click(page.editInformationOption);
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.settingsEdit}$`),
      {},
      data.expected.editPageOpened,
    );
    await page.waitForEditPage();
    // Шаг 3: замена значения "Name displayed".
    await page.fill(page.nameInput, data.newName);
    // Шаг 4: ссылка "Technician App Information" в навигации над формой.
    await page.click(page.breadcrumbLink);
    await page.checkVisibility(page.overviewPanel, data.expected.overviewOpened);
    await page.checkText(page.nameValue, original, expectedResult);
  }
}
