import { test, type Locator, type Page } from '@playwright/test';
import { TECHNICIAN_APP_INFORMATION_NAME_EDIT as data } from '../testdata/technicianAppInformationNameEdit.js';
import { TECHNICIAN_APP_INFORMATION_SAVE as saveData } from '../testdata/technicianAppInformationSave.js';
import { WebPageObject } from './WebPageObject.js';

type NameEditFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianAppInformationNameEditFixtures.js').test>[2]
>[0];

type SaveFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianAppInformationSaveFixtures.js').test>[2]
>[0];

/** Данные кейса, которые различаются у кейсов редактирования "Name displayed". */
export type NameEditCaseData = {
  /** Новое значение "Name displayed" из кейса. */
  newName: string;
  /** Имя по умолчанию: восстанавливается, если прошлый прогон оставил новое значение. */
  defaultName: string;
};

/** Страница "Technician App Information" техника и её страница редактирования "Edit information". */
export class TechnicianAppInformationNameEditPage extends WebPageObject {
  /** Значение "Name displayed", зафиксированное до шага 1. */
  private originalName: string | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   * @param caseData Новое имя и имя по умолчанию кейса; по умолчанию — данные AA-900781-001.
   */
  constructor(
    readonly page: Page,
    readonly caseData: NameEditCaseData = data,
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
   * Находит кнопку 3dot в блоке OVERVIEW.
   * @returns Локатор контекстного меню блока OVERVIEW.
   */
  get overviewMenuButton(): Locator {
    return this.overviewPanel.locator('app-panel-action-bar app-context-menu');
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
   * Находит значение "Name displayed" в блоке OVERVIEW.
   * @returns Локатор содержимого пары "Name displayed".
   */
  get displayedName(): Locator {
    return this.overviewPanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.nameLabel }) })
      .locator('app-pair-content');
  }

  /**
   * Находит страницу редактирования информации приложения техника.
   * @returns Локатор компонента app-company-edit.
   */
  get editForm(): Locator {
    return this.page.locator('app-company-edit');
  }

  /**
   * Находит поле "Name displayed" страницы редактирования.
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
    await this.waitFor(this.displayedName.filter({ hasText: /\S/ }));
  }

  /**
   * Читает текущее значение "Name displayed" блока OVERVIEW.
   * @returns Отображаемое имя без пробелов по краям.
   */
  async readDisplayedName(): Promise<string> {
    return test.step(`Прочитать значение поля [поле=${data.nameLabel}]`, async () =>
      (await this.displayedName.innerText()).trim());
  }

  /**
   * Через 3dot блока OVERVIEW открывает "Edit information", вводит имя и сохраняет форму.
   * @param name Значение "Name displayed".
   */
  async saveDisplayedName(name: string): Promise<void> {
    await this.click(this.overviewMenuButton);
    await this.click(this.editInformationOption);
    await this.fill(this.nameInput, name);
    await this.clickSave();
    await this.checkText(this.displayedName, name);
  }

  /**
   * Нажимает "Save" и дожидается успешного сохранения и возврата на страницу OVERVIEW.
   * @param options waitForOverview=false — не ждать возврата на OVERVIEW (его проверяет сценарий).
   */
  async clickSave(options: { waitForOverview?: boolean } = {}): Promise<void> {
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.saveSettings,
    );
    await this.click(this.saveButton);
    const response = await saved;
    if (!response.ok()) {
      throw new Error(`Сохранение вернуло HTTP ${response.status()}`);
    }
    if (options.waitForOverview === false) return;
    await test.step(`Дождаться страницы OVERVIEW [путь=${data.routes.settings}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.settings}$`));
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, открытие страницы и фиксация исходного имени.
   * Если прошлый прогон оставил новое значение, сначала возвращает имя по умолчанию.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAppInformation();
    if ((await this.readDisplayedName()) === this.caseData.newName) {
      await this.saveDisplayedName(this.caseData.defaultName);
    }
    this.originalName = await this.readDisplayedName();
  }

  /**
   * Выполняет Cleanup: возвращает исходное значение "Name displayed", если оно изменилось.
   */
  async restoreOriginalName(): Promise<void> {
    const originalName = this.originalName;
    if (originalName === undefined) return;
    await this.openAppInformation();
    if ((await this.readDisplayedName()) === originalName) return;
    await this.saveDisplayedName(originalName);
  }

  /**
   * Сценарий AA-900781-001: "Name displayed" редактируется через "Edit information" и сохраняется.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNameDisplayedSaved({
    nameEditPage: page,
    expectedResult,
  }: NameEditFixtures): Promise<void> {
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
    await page.checkVisibility(page.nameInput, data.expected.editPageOpened);
    // Шаг 3: новое значение "Name displayed".
    await page.fill(page.nameInput, data.newName);
    // Шаг 4: Save.
    await page.clickSave();
    await page.checkText(page.displayedName, data.newName, expectedResult);
  }

  /**
   * Сценарий AA-900789-001: "Save" закрывает страницу редактирования и применяет новое "Name displayed".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSaveClosesEditPage({
    saveEditPage: page,
    expectedResult,
  }: SaveFixtures): Promise<void> {
    const expected = saveData.expected;
    // Шаг 1: 3dot в блоке OVERVIEW.
    await page.click(page.overviewMenuButton);
    await page.checkVisibility(page.editInformationOption, expected.dropdownOpened);
    // Шаг 2: Edit information.
    await page.click(page.editInformationOption);
    await page.checkUrl(
      page.page,
      new RegExp(`${saveData.routes.settingsEdit}$`),
      {},
      expected.editPageOpened,
    );
    await page.checkVisibility(page.nameInput, expected.editPageOpened);
    // Шаг 3: новое значение "Name displayed".
    await page.fill(page.nameInput, saveData.newName);
    // Шаг 4: Save; закрытие страницы редактирования решает проверка 4.1, а не ожидание в clickSave.
    await page.clickSave({ waitForOverview: false });
    await page.checkUrl(
      page.page,
      new RegExp(`${saveData.routes.settings}$`),
      {},
      expected.editPageClosed,
    );
    await page.checkElementCount(page.editForm, 0, expected.editPageClosed);
    await page.checkText(page.displayedName, saveData.newName, expectedResult);
  }
}
