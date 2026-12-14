import { test, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { CONFIGURATION_DELETE_IN_USE as data } from '../testdata/configurationDeleteInUse.w8.js';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.w8.js';
import { isRunName } from '../testdata/runData.w5.js';
import { SWITCH_CUSTOM_CONFIG as switchData } from '../testdata/switchCustomConfig.w7.js';
import { ConfigurationPageMenuPage } from './ConfigurationPageMenuPage.w8-1.js';

type ConfigurationDeleteInUseFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationDeleteInUseFixtures.w8.js').test>[2]
>[0];

/**
 * Удаление используемой конфигурации техника A (AA-900666-001): "Delete" в меню 3dot страницы
 * конфигурации, которую использует ECU-профиль, отклоняется окном "Configuration is in use", конфигурация
 * остаётся в списке. Preconditions через UI создают свою Custom ECM-конфигурацию и черновую копию профиля
 * на ней, Cleanup удаляет копию и конфигурацию по их id через UI.
 */
export class ConfigurationDeleteInUsePage extends ConfigurationPageMenuPage {
  /** Имя своей черновой копии профиля с меткой прогона. */
  readonly copyName: string;
  /** Идентификатор своей черновой копии из ответа на "Create" (для Cleanup). */
  private copyId: number | undefined;
  /** Запросы DELETE конфигурации, отправленные во время шагов кейса. */
  private readonly deleteRequests: string[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих данных.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
    this.copyName = data.buildCopyName(attempt);
  }

  /**
   * Находит опцию "Delete" в раскрытом меню 3dot страницы конфигурации.
   * @returns Локатор названия опции.
   */
  get deleteOption(): Locator {
    return this.pageMenuDropdown
      .locator(data.selectors.menuItem)
      .locator(data.selectors.menuItemTitle)
      .filter({ hasText: mainInfo.buildExactPattern(data.deleteOption) });
  }

  /**
   * Находит информационное окно (любое открытое).
   * @returns Локатор окна.
   */
  get infoModal(): Locator {
    return this.page.locator(data.selectors.infoModal);
  }

  /**
   * Находит заголовок "Configuration is in use" информационного окна.
   * @returns Локатор заголовка.
   */
  get inUseModalTitle(): Locator {
    return this.infoModal
      .locator(data.selectors.modalTitle)
      .filter({ hasText: mainInfo.buildExactPattern(data.inUseTitle) });
  }

  /**
   * Находит окно подтверждения удаления "Delete this configuration?".
   * @returns Локатор окна.
   */
  get deleteModal(): Locator {
    return this.page.locator(data.selectors.deleteModal);
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator(data.selectors.profileMenuButton).first();
  }

  /**
   * Находит поле имени окна копирования профиля.
   * @returns Локатор поля.
   */
  get copyNameInput(): Locator {
    return this.page.locator(data.selectors.copyNameInput);
  }

  /**
   * Находит чекбокс "Open in editor" окна копирования профиля.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator(data.selectors.openInEditorCheckbox);
  }

  /**
   * Находит блок "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS".
   * @returns Локатор блока.
   */
  get profileConfigPanel(): Locator {
    return this.page.locator(data.selectors.filesTabPanel).filter({
      has: this.page.locator(data.selectors.panelHeader, { hasText: switchData.panelTitle }),
    });
  }

  /**
   * Находит отображаемый шаг окна "Switch configuration".
   * @returns Локатор шага.
   */
  get switchModal(): Locator {
    return this.page.locator(`${data.selectors.switchModalStep}:not(.hidden-step)`);
  }

  /**
   * Находит все шаги окна "Switch configuration" (для ожидания его закрытия).
   * @returns Локатор шагов.
   */
  get switchModalSteps(): Locator {
    return this.page.locator(data.selectors.switchModalStep);
  }

  /**
   * Находит пункт раскрытого контекстного меню по точному тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getContextMenuItem(text: string): Locator {
    return this.page
      .locator(data.selectors.menuItem)
      .filter({ hasText: mainInfo.buildExactPattern(text) });
  }

  /**
   * Находит кнопку окна по точному тексту.
   * @param host Селектор окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getHostButton(host: string, text: string): Locator {
    return this.page
      .locator(`${host} ${data.selectors.button}`)
      .filter({ hasText: mainInfo.buildExactPattern(text) });
  }

  /**
   * Находит строку конфигурации ECM в окне "Switch configuration" по имени.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getEcmConfigRow(name: string): Locator {
    return this.switchModal
      .locator(data.selectors.switchConfigList)
      .filter({
        has: this.page.locator(data.selectors.switchConfigBadge, {
          hasText: mainInfo.buildExactPattern('ECM'),
        }),
      })
      .locator(data.selectors.switchConfigRow)
      .filter({
        has: this.page.locator(data.selectors.switchConfigName, {
          hasText: mainInfo.buildExactPattern(name),
        }),
      });
  }

  /**
   * Копирует public-профиль "AAT-REAL pub 5" в черновик через UI: вкладка INFO → 3dot → "Copy" →
   * имя с меткой прогона, без открытия редактора → "Create" → "OK". Id копии — из ответа приложению.
   */
  async copyTemplateToDraft(): Promise<void> {
    const sourceId = data.templateProfileId;
    const loaded = this.waitForAppResponse('GET', switchData.api.buildProfile(sourceId));
    await this.openRoute(switchData.routes.buildProfileTab('public', sourceId, 'info'));
    await loaded();
    const suggested = this.waitForAppResponse('PUT', switchData.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getContextMenuItem(switchData.menu.copy));
    await suggested();
    await this.fill(this.copyNameInput, this.copyName);
    await this.checkValue(this.copyNameInput, this.copyName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.waitForAppResponse('POST', switchData.api.copyProfile);
    await this.click(this.getHostButton('app-modal-footer', switchData.buttons.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, `копирование профиля ${sourceId} принято стендом`);
    this.copyId = ((await response.json()) as { id: number }).id;
    await this.click(this.getHostButton(data.selectors.infoModal, data.okButton));
    await this.waitFor(this.infoModal, 'detached');
  }

  /**
   * Переключает ECM своей копии на свою конфигурацию через UI: вкладка "BINARIES & CONFIGURATIONS" →
   * 3dot блока "PROFILE CONFIGURATION" → "Switch configuration" → своя конфигурация → "Confirm".
   * @param id Идентификатор своей копии.
   */
  async selectOwnConfigForCopyEcm(id: number): Promise<void> {
    const loaded = this.waitForAppResponse('GET', switchData.api.buildProfile(id));
    await this.openRoute(switchData.routes.buildProfileTab('draft', id, 'files'));
    await loaded();
    await this.waitFor(this.profileConfigPanel);
    await this.click(this.profileConfigPanel.locator(data.selectors.panelMenuButton));
    await this.click(this.getContextMenuItem(switchData.menu.switchConfiguration));
    const row = this.getEcmConfigRow(this.customConfigName);
    await this.click(row);
    await this.checkClass(row, /(^|\s)check(\s|$)/);
    const switched = this.waitForAppResponse('POST', switchData.api.buildSwitchConfig(id));
    await this.click(
      this.switchModal
        .locator(`app-modal-footer ${data.selectors.button}`)
        .filter({ hasText: mainInfo.buildExactPattern(switchData.buttons.confirm) }),
    );
    const response = await switched();
    await this.checkEqual(response.ok(), true, 'переключение ECM копии принято стендом');
    await this.waitFor(this.switchModalSteps.first(), 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация, черновая копия
   * "AAT-REAL pub 5", переключение ECM копии на свою конфигурацию и открытие страницы конфигурации.
   */
  async prepareInUseCase(): Promise<void> {
    await this.prepareCase();
    await this.copyTemplateToDraft();
    if (this.copyId === undefined) throw new Error(`Копия "${this.copyName}" не создана`);
    await this.selectOwnConfigForCopyEcm(this.copyId);
    await this.openConfigurationsList();
    await this.openConfigurationFromList(this.customConfigName);
  }

  /**
   * Начинает записывать запросы DELETE конфигураций, отправленные страницей.
   */
  startDeleteRequestTracking(): void {
    this.page.on('request', (request: Request) => {
      if (
        request.method() === 'DELETE' &&
        data.api.deleteConfig.test(new URL(request.url()).pathname)
      )
        this.deleteRequests.push(request.url());
    });
  }

  /**
   * Возвращает число записанных запросов DELETE конфигураций.
   * @returns Число запросов.
   */
  countDeleteRequests(): number {
    return this.deleteRequests.length;
  }

  /**
   * Выбирает опцию "Delete" раскрытого меню 3dot.
   */
  async selectDeleteOption(): Promise<void> {
    await this.click(this.deleteOption);
  }

  /**
   * Нажимает "OK" информационного окна и дожидается его закрытия.
   */
  async closeInfoModal(): Promise<void> {
    await this.click(this.getHostButton(data.selectors.infoModal, data.okButton));
    await this.waitFor(this.infoModal, 'detached');
  }

  /**
   * Cleanup: закрывает открытое информационное окно кнопкой "OK".
   */
  async closeOpenInfoModal(): Promise<void> {
    if ((await this.infoModal.count()) === 0) return;
    await this.closeInfoModal();
  }

  /**
   * Открывает "Configurations" ссылкой бокового меню и дожидается первой порции списка; общее число
   * конфигураций берётся из ответа на запрос, который отправило приложение.
   */
  async openConfigurationsFromSidebar(): Promise<void> {
    const firstPage = this.trackConfigurationsPage(0);
    firstPage.catch(() => undefined);
    await this.click(this.page.locator(data.selectors.sidebarConfigurationsLink));
    await this.waitForListLoaded(mainInfo.api.configurations, firstPage);
    const body = (await (await firstPage).json()) as { countTotal: number };
    this.totalCount = body.countTotal;
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      const path = switchData.routes.buildProfileTab(folder, id, 'info');
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        this.page.goto(new URL(path, this.page.url()).href, {
          timeout: switchData.slowResponseTimeoutMs,
        }));
      const isFound = await Promise.race([
        this.profileMenuButton
          .waitFor({ timeout: switchData.slowResponseTimeoutMs })
          .then(() => true),
        this.page
          .waitForURL(/\/wp\/notFound/, { timeout: switchData.slowResponseTimeoutMs })
          .then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.waitFor(this.visibleSpinner.first(), 'detached');
      await this.click(this.profileMenuButton);
      await this.click(this.getContextMenuItem(data.deleteOption));
      await this.checkText(
        this.page.locator(`${data.selectors.deleteProfileModal} ${data.selectors.modalTitle}`),
        data.deleteProfileModalTitle,
      );
      const deleted = this.waitForAppResponse('DELETE', data.api.deleteProfileItems);
      await this.click(this.getHostButton(data.selectors.deleteProfileModal, data.deleteOption));
      const response: Response = await deleted();
      await this.checkEqual(response.ok(), true, `профиль ${id} удалён`);
      return;
    }
  }

  /**
   * Cleanup: удаляет только свою черновую копию этого прогона (id из ответа на "Create", имя с меткой
   * прогона) по id через UI.
   */
  async deleteCaseCopy(): Promise<void> {
    const id = this.copyId;
    if (id === undefined || !isRunName(this.copyName)) return;
    await this.deleteOwnProfileById(id);
    this.copyId = undefined;
  }

  /**
   * Сценарий AA-900666-001: 3dot (1.1) → "Delete" отклонён (2.1) → "Configurations" в боковом меню (3.1).
   * @param fixtures Открытая страница своей используемой конфигурации и текст пункта 3.1.
   */
  static async checkUsedConfigurationNotDeleted({
    configurationDeleteInUsePage: page,
    expectedResult,
  }: ConfigurationDeleteInUseFixtures): Promise<void> {
    const name = page.customConfigName;
    page.startDeleteRequestTracking();
    // Шаг 1: нажать 3dot — 1.1 дропдаун с опцией "Delete".
    await page.openPageMenu();
    await page.checkVisibility(page.pageMenuDropdown, data.expected.menu);
    await page.checkVisibility(page.deleteOption, data.expected.menu);
    // Шаг 2: выбрать "Delete" — 2.1 удаление отклонено, конфигурация не удаляется.
    await page.selectDeleteOption();
    await page.checkVisibility(page.inUseModalTitle, data.expected.rejected);
    await page.checkElementCount(page.deleteModal, 0, data.expected.rejected);
    await page.checkEqual(
      page.countDeleteRequests(),
      0,
      'запросы удаления конфигурации',
      data.expected.rejected,
    );
    await page.closeInfoModal();
    await page.checkUrl(page.page, mainInfo.configPageUrl, {}, data.expected.rejected);
    await page.checkVisibility(page.findLastCrumb(name), data.expected.rejected);
    // Шаг 3: открыть "Configurations" в боковом меню — 3.1 конфигурация остаётся в списке.
    await page.openConfigurationsFromSidebar();
    const row = await page.scrollToConfiguration(name);
    await page.checkElementCount(row, 1, expectedResult);
    await page.checkVisibility(row, expectedResult);
    await page.checkEqual(page.countDeleteRequests(), 0, 'запросы удаления', expectedResult);
  }
}
