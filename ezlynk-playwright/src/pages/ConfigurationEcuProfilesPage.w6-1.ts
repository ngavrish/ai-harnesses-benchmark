import { test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { CONFIGURATION_ECU_PROFILES as data } from '../testdata/configurationEcuProfiles.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w6-1.js';

type ConfigurationEcuProfilesFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationEcuProfilesFixtures.w6.js').test>[2]
>[0];

/**
 * Вкладка "ECU PROFILES" своей custom-конфигурации техника A (AA-900643-001). Preconditions через UI создают
 * свою Custom ECM-конфигурацию визардом "Add configuration", черновую копию "AAT-REAL pub 5" ("Copy" на вкладке
 * INFO шаблона) и переключают ECM копии на свою конфигурацию ("Switch configuration"); Cleanup удаляет копию
 * и конфигурацию по id через UI.
 */
export class ConfigurationEcuProfilesPage extends ConfigurationCreationPage {
  /** Имя своей Custom ECM-конфигурации с меткой прогона. */
  readonly customConfigName: string;
  /** Имя своей черновой копии профиля с меткой прогона. */
  readonly copyName: string;
  /** Идентификатор своей конфигурации из ответа на "Create" (для Cleanup). */
  private customConfigId: number | undefined;
  /** Идентификатор своей черновой копии из ответа на "Create" окна "Copy" (для Cleanup). */
  protected copyId: number | undefined;
  /** Время появления текущего шага визарда "Add configuration" по performance.now() браузера. */
  private configStepShownAt = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих данных.
   * @param customConfigName Имя своей конфигурации с меткой прогона; по умолчанию — имя кейса AA-900643.
   * @param copyName Имя своей копии с меткой прогона; по умолчанию — имя кейса AA-900643.
   */
  constructor(
    page: Page,
    attempt: number,
    customConfigName: string = data.buildCustomConfigName(attempt),
    copyName: string = data.buildCopyName(attempt),
  ) {
    super(page);
    this.customConfigName = customConfigName;
    this.copyName = copyName;
  }

  /**
   * Находит вкладку "ECU PROFILES (N)" страницы конфигурации.
   * @returns Локатор вкладки.
   */
  get ecuProfilesTab(): Locator {
    return this.page.locator(data.selectors.tab).filter({ hasText: data.tabs.ecuProfiles });
  }

  /**
   * Находит строки списка профилей вкладки "ECU PROFILES".
   * @returns Локатор строк.
   */
  get profileRows(): Locator {
    return this.page.locator(data.selectors.row);
  }

  /**
   * Находит строку своей копии профиля в списке вкладки "ECU PROFILES".
   * @returns Локатор строки.
   */
  get copyRow(): Locator {
    return this.profileRows.filter({ hasText: this.copyName });
  }

  /**
   * Находит пункт открытого контекстного меню по точному тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getMenuItem(text: string): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: data.buildExactPattern(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page
      .locator(`${host} app-button`)
      .filter({ hasText: data.buildExactPattern(text) });
  }

  /**
   * Находит переключатель шага "1. Select type and module" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-custom", "module-ecm").
   * @returns Локатор метки переключателя.
   */
  getConfigRadio(suffix: string): Locator {
    return this.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"] label`);
  }

  /**
   * Находит строку Cal ID кейса на шаге "4. Link Cal IDs".
   * @returns Локатор строки Cal ID.
   */
  get configCalIdItem(): Locator {
    return this.wizardStep.locator('.data-list-item').filter({
      has: this.page.locator('.calid-name-column', {
        hasText: data.buildExactPattern(data.configWizard.calId),
      }),
    });
  }

  /**
   * Находит блок "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS" профиля.
   * @returns Локатор блока.
   */
  get configPanel(): Locator {
    return this.page.locator('app-container.container-ecu-profile-files > app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.configPanelTitle }),
    });
  }

  /**
   * Находит отображаемый шаг окна "Switch configuration".
   * @returns Локатор шага окна.
   */
  get switchModal(): Locator {
    return this.page.locator(
      'app-switch-ecu-map-config-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит строку конфигурации в списке модуля ECM окна "Switch configuration".
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getEcmConfigRow(name: string): Locator {
    return this.switchModal
      .locator('app-ecu-profile-map-configs > .config')
      .filter({ has: this.page.locator('.head app-badge', { hasText: /^\s*ECM\s*$/ }) })
      .locator('.list-item._config')
      .filter({
        has: this.page.locator('.list-item__config-name', {
          hasText: data.buildExactPattern(name),
        }),
      });
  }

  /**
   * Ставит ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться ответа стенда [путь=${path}]`, () => pending);
  }

  /**
   * Запоминает момент появления шага визарда по часам браузера.
   */
  async recordConfigStepShown(): Promise<void> {
    this.configStepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Дожидается задержки app-button после появления шага: более раннее нажатие стенд отбрасывает.
   */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: this.configStepShownAt, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      ));
  }

  /**
   * Нажимает "Next" шага визарда после задержки и дожидается следующего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitConfigStep(nextTitle: RegExp): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.getFooterButton('_next'));
    await this.checkText(this.wizardTitle, nextTitle);
    await this.recordConfigStepShown();
  }

  /**
   * Сохраняет sample_config.csv по ссылке "Sample file" шага загрузки. Временный файл загрузки — без
   * расширения, а поле принимает только .csv, поэтому файл передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки: имя, тип и содержимое.
   */
  async saveSampleFile(): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
    const { sampleFileName } = data.configWizard;
    const pending = this.page.waitForEvent('download', { timeout: data.slowResponseTimeoutMs });
    pending.catch(() => undefined);
    await this.click(this.wizardStep.locator('.sample-config-link'));
    const download = await test.step(`Дождаться файла [имя=${sampleFileName}]`, () => pending);
    await this.checkEqual(
      download.suggestedFilename(),
      sampleFileName,
      'имя файла примера конфигурации',
    );
    const buffer = await readFile(await download.path());
    await download.delete();
    return { name: sampleFileName, mimeType: 'text/csv', buffer };
  }

  /**
   * Создаёт свою Custom ECM-конфигурацию визардом "Add configuration": тип и модуль →
   * sample_config.csv → имя → Cal ID → "Next" → "Create"; id берётся из ответа на "Create".
   */
  async createCustomConfig(): Promise<void> {
    const { titles, buttons } = data.configWizard;
    const listed = this.startAppResponseWait('GET', data.api.configurations);
    await this.openRoute(data.routes.configurations);
    await listed();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.getConfigRadio('type-custom'));
    await this.recordConfigStepShown();
    await this.click(this.getConfigRadio('type-custom'));
    await this.click(this.getConfigRadio('module-ecm'));
    await this.submitConfigStep(titles.upload);
    const file = await this.saveSampleFile();
    const validated = this.startAppResponseWait('POST', data.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    await this.checkEqual((await validated()).ok(), true, 'файл конфигурации принят стендом');
    await this.waitFor(this.wizardStep.locator('app-file-uploader app-single-file'));
    await this.submitConfigStep(titles.name);
    await this.fill(
      this.wizardStep.locator('input[formcontrolname="name"]'),
      this.customConfigName,
    );
    await this.submitConfigStep(titles.calIds);
    await this.click(this.configCalIdItem);
    await this.waitFor(this.configCalIdItem.locator('.calid-icon-column img[src*="blue-tick"]'));
    await this.submitConfigStep(titles.comments);
    await this.submitConfigStep(titles.notes);
    const created = this.startAppResponseWait('POST', data.api.configurations);
    await this.waitForClickDelay();
    await this.click(
      this.wizardStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(buttons.create) }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, 'своя Custom ECM-конфигурация создана');
    const id = ((await response.json()) as { id: number }).id;
    this.customConfigId = id;
    const infoPath = data.routes.buildConfigInfo(id);
    await test.step(`Дождаться страницы конфигурации [путь=${infoPath}]`, () =>
      this.page.waitForURL((url) => url.pathname === infoPath, {
        timeout: data.slowResponseTimeoutMs,
      }));
  }

  /**
   * Копирует public-шаблон в DRAFT: вкладка "INFO" шаблона → 3dot → "Copy" без открытия редактора →
   * "Create" → "OK"; id копии берётся из ответа на "Create".
   */
  async copyTemplateToDraft(): Promise<void> {
    await this.openRoute(data.routes.buildProfileTab('public', data.templateProfileId, 'info'));
    const nameInput = this.page.locator('input[formcontrolname="name"]');
    const openInEditor = this.page.locator('app-check-box.open-in-editor');
    const copyName = this.startAppResponseWait('PUT', data.api.copyName);
    await this.click(this.page.locator(data.selectors.profileMenuButton));
    await this.click(this.getMenuItem(data.menu.copy));
    await copyName();
    await this.fill(nameInput, this.copyName);
    await this.checkValue(nameInput, this.copyName);
    const checkedIcon = openInEditor.locator('.icon.checked');
    await this.waitFor(openInEditor.locator('.icon'));
    if (await checkedIcon.count()) await this.click(openInEditor);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startAppResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.buttons.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование шаблона принято стендом');
    this.copyId = ((await response.json()) as { id: number }).id;
    await this.click(this.getModalButton('app-info-modal', data.buttons.ok));
    await this.waitFor(this.page.locator('app-info-modal .app-modal__content'), 'detached');
  }

  /**
   * Переключает ECM своей копии на свою конфигурацию: вкладка "BINARIES & CONFIGURATIONS" копии →
   * 3dot блока "PROFILE CONFIGURATION" → "Switch configuration" → своя конфигурация → "Confirm".
   * @param id Идентификатор своей копии.
   */
  async submitCopyConfigSwitch(id: number): Promise<void> {
    const loaded = this.startAppResponseWait('GET', data.api.buildProfile(id));
    await this.openRoute(data.routes.buildProfileTab('draft', id, 'files'));
    await loaded();
    await this.waitFor(this.configPanel);
    await this.click(
      this.configPanel.locator('app-panel-action-bar app-context-menu .dropdown-icon'),
    );
    await this.click(this.getMenuItem(data.menu.switchConfiguration));
    const row = this.getEcmConfigRow(this.customConfigName);
    await this.click(row);
    await this.checkClass(row, data.checkedClass);
    const switched = this.startAppResponseWait('POST', data.api.buildSwitchConfig(id));
    await this.click(
      this.switchModal
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(data.buttons.confirm) }),
    );
    await this.checkEqual((await switched()).ok(), true, 'переключение ECM копии принято стендом');
    await this.waitFor(
      this.page.locator('app-switch-ecu-map-config-modal app-modal-wizard-step').first(),
      'detached',
    );
  }

  /**
   * Открывает вкладку "MAIN INFO" своей конфигурации по её id.
   * @param id Идентификатор своей конфигурации.
   */
  async openOwnMainInfo(id: number): Promise<void> {
    const loaded = this.startAppResponseWait('GET', data.api.buildConfig(id));
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator(data.selectors.tab).filter({ hasText: data.mainInfoTab }));
    await test.step(`Дождаться вкладки MAIN INFO [имя=${this.customConfigName}]`, () =>
      this.page.waitForURL(data.mainInfoUrl));
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация, черновая копия "AAT-REAL pub 5",
   * переключение ECM копии на свою конфигурацию и открытие "MAIN INFO" конфигурации.
   */
  async prepareEcuProfilesCase(): Promise<void> {
    await this.openRoute('/');
    const customers = this.trackListResponse(data.api.customers);
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.createCustomConfig();
    await this.copyTemplateToDraft();
    if (this.copyId === undefined || this.customConfigId === undefined)
      throw new Error('Своя копия или конфигурация кейса не создана');
    await this.submitCopyConfigSwitch(this.copyId);
    await this.openOwnMainInfo(this.customConfigId);
  }

  /**
   * Шаг 1: открывает вкладку "ECU PROFILES" и дожидается строки своей копии.
   */
  async openEcuProfilesTab(): Promise<void> {
    await this.click(this.ecuProfilesTab);
    await test.step(`Дождаться списка профилей [тайм-аут=${data.listTimeoutMs}]`, () =>
      this.copyRow.first().waitFor({ timeout: data.listTimeoutMs }));
  }

  /**
   * Читает число профилей из названия вкладки "ECU PROFILES (N)".
   * @returns Число N.
   */
  async readTabCounter(): Promise<number> {
    const tab = this.ecuProfilesTab;
    return test.step(`Прочитать счётчик вкладки [локатор=${tab}]`, async () => {
      const match = data.tabs.counter.exec(await tab.innerText());
      if (!match?.[1]) throw new Error('В названии вкладки "ECU PROFILES" нет числа');
      return Number(match[1]);
    });
  }

  /**
   * Cleanup: удаляет свою черновую копию (только имя с меткой прогона) по id через вкладку "INFO":
   * 3dot → "Delete" → "Delete" в окне удаления.
   */
  async deleteCaseCopy(): Promise<void> {
    const id = this.copyId;
    if (id === undefined || !isRunName(this.copyName)) return;
    await this.openRoute(data.buildCopyInfoRoute(id));
    await this.click(this.page.locator(data.selectors.profileMenuButton));
    await this.click(this.getMenuItem(data.deleteText));
    const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteText));
    await this.checkEqual((await deleted()).ok(), true, 'удаление копии принято стендом');
    this.copyId = undefined;
  }

  /**
   * Cleanup: удаляет свою Custom ECM-конфигурацию (только имя с меткой прогона) по id на её странице:
   * 3dot → "Delete" → "Delete" в окне подтверждения.
   */
  async deleteCustomConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(this.customConfigName)) return;
    const loaded = this.startAppResponseWait('GET', data.api.buildConfig(id));
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(data.configWizard.buttons.delete));
    const deleted = this.startAppResponseWait('DELETE', data.api.buildConfig(id));
    await this.click(this.getModalButton('app-delete-modal', data.configWizard.buttons.delete));
    await this.checkEqual((await deleted()).ok(), true, `конфигурация ${id} удалена`);
    this.customConfigId = undefined;
  }

  /**
   * Сценарий AA-900643-001: вкладка "ECU PROFILES" своей custom-конфигурации показывает профили техника,
   * использующие её (1.1): своя копия в списке, число строк равно счётчику вкладки и числу таких профилей.
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 1.1.
   */
  static async checkConfigurationEcuProfiles({
    configurationEcuProfilesPage: page,
    expectedResult,
  }: ConfigurationEcuProfilesFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "ECU PROFILES".
    await page.openEcuProfilesTab();
    // 1.1: в списке профиль техника, использующий конфигурацию.
    await page.checkVisibility(page.copyRow, data.steps.copyRow);
    // 1.1: в списке только профили, использующие конфигурацию (счётчик вкладки = 1 своей копии).
    await page.checkEqual(
      await page.readTabCounter(),
      data.expectedProfileCount,
      'счётчик вкладки "ECU PROFILES"',
      data.steps.rowCount,
    );
    await page.checkElementCount(page.profileRows, data.expectedProfileCount, expectedResult);
  }
}
