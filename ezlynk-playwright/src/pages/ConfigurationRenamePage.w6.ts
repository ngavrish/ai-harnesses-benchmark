import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_RENAME as data } from '../testdata/configurationRename.w6.js';
import { CONFIGURATION_BREADCRUMBS as crumbs } from '../testdata/configurationBreadcrumbs.js';
import { CONFIGURATION_RELINK_CAL_ID as relink } from '../testdata/configurationRelinkCalId.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { ConfigurationRelinkCalIdPage } from './ConfigurationRelinkCalIdPage.w6.js';

type ConfigurationRenameFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRenameFixtures.w6.js').test>[2]
>[0];

/**
 * Готовит регулярное выражение точного совпадения текста с учётом пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение для текста.
 */
function createExactTextPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Страница конфигурации администратора: "Edit name" в меню заголовка и окно "EDIT CONFIGURATION NAME".
 * Preconditions создают собственную TCM-конфигурацию "AA-901191" с меткой прогона, Cleanup возвращает
 * исходное имя и удаляет её.
 * Работает только через UI: имена читаются с экрана (заголовок, крошки, строки списка), ответы стенда
 * ждутся только на запросы самого приложения.
 */
export class ConfigurationRenamePage extends ConfigurationRelinkCalIdPage {
  /** Исходное имя конфигурации кейса "AA-901191" с меткой прогона. */
  override readonly configurationName = data.configurationName;

  /** Новое имя "AA-901191 renamed" с меткой прогона. */
  readonly renamedName = data.renamedName;

  /** Адрес страницы своей конфигурации, записанный в Preconditions (Cleanup открывает её напрямую). */
  configurationUrl = '';

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовому классу входа администратора).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит открытый дропдаун меню заголовка конфигурации.
   * @returns Локатор дропдауна.
   */
  get configurationDropdown(): Locator {
    return this.page.locator('app-baseline-configuration-context-menu .dropdown-container');
  }

  /**
   * Находит опцию "Edit name" в дропдауне заголовка конфигурации.
   * @returns Локатор названия опции.
   */
  get editNameOption(): Locator {
    return this.configurationDropdown
      .locator('app-context-menu-item .title')
      .filter({ hasText: createExactTextPattern(data.editNameOption) });
  }

  /**
   * Находит окно "EDIT CONFIGURATION NAME".
   * @returns Локатор окна.
   */
  get renameModal(): Locator {
    return this.page.locator('app-edit-configuration-name-modal');
  }

  /**
   * Находит поле имени в окне "EDIT CONFIGURATION NAME".
   * @returns Локатор поля.
   */
  get renameInput(): Locator {
    return this.renameModal.locator('input[name="name"]');
  }

  /**
   * Находит кнопку "Save" окна "EDIT CONFIGURATION NAME".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.renameModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: data.saveButton });
  }

  /**
   * Находит заголовок страницы конфигурации (имя конфигурации).
   * @returns Локатор заголовка.
   */
  get configurationTitle(): Locator {
    return this.page.locator('app-panel-header.g-color-darkBlue .title');
  }

  /**
   * Находит строку конфигурации с указанным именем в таблице вкладки "CONFIGURATIONS".
   * @param name Точное имя конфигурации.
   * @returns Локатор названия конфигурации.
   */
  getConfigurationRow(name: string): Locator {
    return this.page
      .locator('app-table-body-row .configuration-list__name')
      .filter({ hasText: createExactTextPattern(name) });
  }

  /**
   * Открывает окно "EDIT CONFIGURATION NAME" через 3dot заголовка, вводит имя и нажимает "Save".
   * @param name Новое имя конфигурации.
   */
  async renameConfiguration(name: string): Promise<void> {
    await this.click(this.configurationMenuButton);
    await this.click(this.editNameOption);
    await this.checkText(this.renameModal.locator('app-modal-title'), data.modalTitle);
    await this.fill(this.renameInput, name);
    await this.waitForButtonDelay(this.saveButton);
    const renamed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        data.api.rename.test(new URL(response.url()).pathname),
      { timeout: data.loadTimeoutMs },
    );
    renamed.catch(() => undefined);
    await this.click(this.saveButton);
    await test.step(`Дождаться сохранения имени конфигурации [имя=${name}]`, async () => {
      const response = await renamed;
      if (!response.ok())
        throw new Error(`Переименование конфигурации вернуло ${response.status()}`);
    });
    await this.checkElementCount(this.renameModal, 0);
  }

  /**
   * Открывает вкладку "CONFIGURATIONS" ссылкой "Configurations" хлебных крошек.
   */
  async openListFromCrumbs(): Promise<void> {
    const listLoaded = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === crumbs.api.list && response.ok(),
      { timeout: data.loadTimeoutMs },
    );
    listLoaded.catch(() => undefined);
    await this.click(this.rootCrumbLink);
    await test.step(`Дождаться списка конфигураций [путь=${crumbs.api.list}]`, () => listLoaded);
    await this.checkUrl(this.page, data.routes.configurations);
  }

  /**
   * Открывает страницу конфигурации по строке таблицы вкладки "CONFIGURATIONS".
   * @param name Точное имя конфигурации.
   */
  async openConfiguration(name: string): Promise<void> {
    const row = this.getConfigurationRow(name);
    await this.waitFor(row);
    await this.click(row);
    await this.checkUrl(this.page, crumbs.routes.configuration);
    await this.checkText(this.lastCrumb, createExactTextPattern(name));
    await this.waitFor(this.configurationMenuButton);
  }

  /**
   * Выполняет Preconditions базового класса и запоминает адрес страницы своей конфигурации для Cleanup.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    this.configurationUrl = this.page.url();
  }

  /**
   * Открывает страницу своей конфигурации по сохранённому адресу и дожидается её имени в крошках.
   * @param url Адрес страницы конфигурации кейса.
   * @returns Имя конфигурации, показанное в крошках.
   */
  async openOwnConfigurationPage(url: string): Promise<string> {
    await test.step(`Открыть страницу своей конфигурации [адрес=${url}]`, async () => {
      await this.page.goto(url, { timeout: data.loadTimeoutMs, waitUntil: 'commit' });
    });
    // Крошки рисуются позже страницы: ждём одно из двух имён кейса.
    const caseNames = [this.configurationName, this.renamedName].map((name) =>
      createExactTextPattern(name).source.slice(1, -1),
    );
    await this.checkText(this.lastCrumb, new RegExp(`^(?:${caseNames.join('|')})$`));
    await this.waitFor(this.configurationMenuButton);
    return (await this.lastCrumb.innerText()).trim();
  }

  /**
   * Удаляет открытую конфигурацию кейса через 3dot заголовка → "Delete configuration".
   */
  async deleteShownConfiguration(): Promise<void> {
    await this.click(this.configurationMenuButton);
    await this.click(this.deleteConfigurationOption);
    await this.waitForButtonDelay(this.deleteConfirmButton);
    const deleted = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        relink.api.delete.test(new URL(response.url()).pathname),
      { timeout: data.loadTimeoutMs },
    );
    deleted.catch(() => undefined);
    await this.click(this.deleteConfirmButton);
    await test.step(`Дождаться удаления конфигурации [имя=${this.configurationName}]`, async () => {
      const response = await deleted;
      if (!response.ok()) throw new Error(`Удаление конфигурации вернуло ${response.status()}`);
    });
  }

  /**
   * Удаляет свою конфигурацию, если Preconditions создали её, но не успели открыть её страницу:
   * ждёт строку с её именем в списке (список дорисовывается частями).
   */
  override async deleteOwnConfiguration(): Promise<void> {
    if (!isRunName(this.configurationName)) return;
    await this.openConfigurationsTab();
    const row = this.ownConfigurationRow;
    const found =
      await test.step(`Дождаться строки своей конфигурации [имя=${this.configurationName}]`, () =>
        row.waitFor({ timeout: data.cleanupLookupMs }).then(
          () => true,
          () => false,
        ));
    if (!found) return;
    await this.openConfiguration(this.configurationName);
    await this.deleteShownConfiguration();
  }

  /**
   * Выполняет Cleanup кейса: возвращает исходное имя через "Edit name" и удаляет свою конфигурацию.
   */
  override async cleanUp(): Promise<void> {
    if (!this.configurationUrl) {
      await this.deleteOwnConfiguration();
      return;
    }
    const shownName = await this.openOwnConfigurationPage(this.configurationUrl);
    if (!isRunName(shownName)) throw new Error('Страница конфигурации кейса показывает чужое имя');
    try {
      if (shownName === this.renamedName) await this.renameConfiguration(this.configurationName);
    } finally {
      await this.deleteShownConfiguration();
    }
  }

  /**
   * Сценарий AA-901191-001: после "Save" в окне "EDIT CONFIGURATION NAME" новое имя видно в заголовке
   * страницы и в списке вкладки "CONFIGURATIONS".
   * @param fixtures Подготовленная страница конфигурации и текст ожидаемого результата.
   */
  static async checkConfigurationRename({
    configurationRenamePage: page,
    expectedResult,
  }: ConfigurationRenameFixtures): Promise<void> {
    // Шаг 1: 3dot заголовка конфигурации.
    await page.click(page.configurationMenuButton);
    await page.checkVisibility(page.configurationDropdown, data.expected.dropdown);
    await page.checkText(
      page.editNameOption,
      createExactTextPattern(data.editNameOption),
      data.expected.dropdown,
    );
    // Шаг 2: опция "Edit name".
    await page.click(page.editNameOption);
    await page.checkText(page.renameModal.locator('app-modal-title'), data.modalTitle);
    // Шаг 3: новое имя в окне "EDIT CONFIGURATION NAME".
    await page.fill(page.renameInput, page.renamedName);
    // Шаг 4: "Save".
    await page.waitForButtonDelay(page.saveButton);
    const renamed = page.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        data.api.rename.test(new URL(response.url()).pathname),
      { timeout: data.loadTimeoutMs },
    );
    renamed.catch(() => undefined);
    await page.click(page.saveButton);
    await test.step(`Дождаться сохранения имени конфигурации [имя=${page.renamedName}]`, async () => {
      const response = await renamed;
      if (!response.ok())
        throw new Error(`Переименование конфигурации вернуло ${response.status()}`);
    });
    await page.checkElementCount(page.renameModal, 0);
    await page.checkText(
      page.configurationTitle,
      createExactTextPattern(page.renamedName),
      data.expected.renamed,
    );
    await page.openListFromCrumbs();
    await page.checkText(page.activeTab, data.configurationsTab, data.expected.renamed);
    await page.checkElementCount(page.getConfigurationRow(page.configurationName), 0);
    await page.checkVisibility(page.getConfigurationRow(page.renamedName), expectedResult);
  }
}
