import { type Locator, type Page, type Request } from '@playwright/test';
import { CONFIGURATION_DELETE_IN_USE as data } from '../testdata/configurationDeleteInUse.js';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.w8.js';
import { isRunName } from '../testdata/runData.js';
import { SWITCH_CUSTOM_CONFIG as switchData } from '../testdata/switchCustomConfig.js';
import { ConfigurationPageMenuPage } from './ConfigurationPageMenuPage.w8.js';

type ConfigurationDeleteInUseFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationDeleteInUseFixtures.js').test>[2]
>[0];

/**
 * Удаление используемой конфигурации техника A (AA-900666-001): "Delete" в меню 3dot страницы
 * конфигурации, которую использует ECU-профиль, отклоняется окном "Configuration is in use", конфигурация
 * остаётся в списке. Preconditions создают свою Custom ECM-конфигурацию и черновую копию профиля на ней,
 * Cleanup удаляет копию и конфигурацию.
 */
export class ConfigurationDeleteInUsePage extends ConfigurationPageMenuPage {
  /** Имя своей черновой копии профиля с меткой прогона. */
  readonly copyName: string;
  /** Идентификатор своей черновой копии (для Cleanup). */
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
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация, черновая копия
   * "AAT-REAL pub 5", переключение ECM копии на свою конфигурацию и открытие страницы конфигурации.
   */
  async prepareInUseCase(): Promise<void> {
    await this.prepareCase();
    const switcher = this.configCreator;
    this.copyId = await switcher.creator.copyProfileToDraft(data.templateProfileId, this.copyName);
    await switcher.openFilesTab('draft', this.copyId);
    await switcher.openSwitchModal();
    const row = switcher.getConfigRow('ECM', this.customConfigName);
    await this.click(row);
    await this.checkClass(row, /(^|\s)check(\s|$)/);
    const response = await switcher.submitSwitch(this.copyId);
    await this.checkEqual(response.ok(), true, 'переключение ECM копии принято стендом');
    await this.waitFor(switcher.switchModalSteps.first(), 'detached');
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
    await this.click(
      this.infoModal
        .locator(data.selectors.button)
        .filter({ hasText: mainInfo.buildExactPattern(data.okButton) }),
    );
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
   * Открывает "Configurations" ссылкой бокового меню и дожидается первой порции списка.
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
   * Cleanup: удаляет свою черновую копию (только имя с меткой прогона) на её вкладке INFO:
   * 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM". Список папки не используется: он грузится
   * порциями по имени, и строка копии может быть не загружена.
   */
  async deleteCaseCopy(): Promise<void> {
    const id = this.copyId;
    if (id === undefined || !isRunName(this.copyName)) return;
    const switcher = this.configCreator;
    const creator = switcher.creator;
    const loaded = switcher.startSlowApiWait('GET', switchData.api.buildProfile(id));
    await this.openRoute(switchData.routes.buildProfileTab('draft', id, 'info'));
    await loaded();
    await this.waitFor(this.visibleSpinner.first(), 'detached');
    await this.click(creator.profileMenuButton);
    await this.click(creator.getMenuItem(data.deleteOption));
    await this.checkText(creator.deleteModalTitle, data.deleteProfileModalTitle);
    const deleted = switcher.startSlowApiWait('DELETE', data.api.deleteProfileItems);
    await this.click(creator.getModalButton(data.selectors.deleteProfileModal, data.deleteOption));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `копия ${id} удалена`);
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
