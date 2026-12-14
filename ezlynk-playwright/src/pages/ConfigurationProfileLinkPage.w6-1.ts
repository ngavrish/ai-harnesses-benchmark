import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_PROFILE_LINK as data } from '../testdata/configurationProfileLink.w6.js';
import { ConfigurationEcuProfilesPage } from './ConfigurationEcuProfilesPage.w6-1.js';

type ConfigurationProfileLinkFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationProfileLinkFixtures.w6.js').test>[2]
>[0];

/**
 * Переход из вкладки "ECU PROFILES" custom-конфигурации техника A на страницу профиля по его имени
 * (AA-900647-001). Preconditions создают свою Custom ECM-конфигурацию и черновую копию профиля на ней,
 * Cleanup удаляет копию и конфигурацию.
 */
export class ConfigurationProfileLinkPage extends ConfigurationEcuProfilesPage {
  /** Идентификатор своей конфигурации из адреса вкладки "ECU PROFILES". */
  private configId = '';

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих данных.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt), data.buildCopyName(attempt));
  }

  /**
   * Находит ссылку-имя своей копии в строке списка вкладки "ECU PROFILES".
   * @returns Локатор имени профиля.
   */
  get copyNameLink(): Locator {
    return this.copyRow
      .first()
      .locator(data.selectors.profileName, { hasText: data.buildExactPattern(this.copyName) });
  }

  /**
   * Находит элементы хлебных крошек страницы.
   * @returns Локатор элементов крошек.
   */
  get breadcrumbItems(): Locator {
    return this.page.locator(data.selectors.crumbs);
  }

  /**
   * Находит последнюю хлебную крошку (текущая страница).
   * @returns Локатор названия последней крошки.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator(data.selectors.lastCrumb);
  }

  /**
   * Находит заголовок блока "ECU PROFILE INFO" страницы профиля.
   * @returns Локатор заголовка блока.
   */
  get profileInfoBlock(): Locator {
    return this.page.getByText(data.selectors.infoBlockTitle, { exact: true });
  }

  /**
   * Выполняет Preconditions: своя Custom ECM-конфигурация и копия профиля на ней, открыта вкладка
   * "ECU PROFILES" конфигурации; запоминает идентификатор конфигурации из адреса.
   */
  async prepareProfileLinkCase(): Promise<void> {
    await this.prepareEcuProfilesCase();
    await this.openEcuProfilesTab();
    const match = data.configIdPattern.exec(this.page.url());
    if (!match?.[1])
      throw new Error('В адресе вкладки "ECU PROFILES" нет идентификатора конфигурации');
    this.configId = match[1];
  }

  /**
   * Шаг 1: нажимает имя своей копии в таблице и дожидается страницы профиля.
   */
  async openCopyProfile(): Promise<void> {
    await this.click(this.copyNameLink);
    const url = data.buildProfilePageUrl(this.configId, this.copyId ?? -1);
    await test.step(`Дождаться страницы профиля [адрес=${url}]`, () =>
      this.page.waitForURL(url, { timeout: data.loadTimeoutMs }));
  }

  /**
   * Проверяет пункт 1.1: открыта страница выбранного профиля с его именем.
   */
  async checkProfilePageOpened(): Promise<void> {
    const url = data.buildProfilePageUrl(this.configId, this.copyId ?? -1);
    await this.checkUrl(this.page, url, {}, data.steps.url);
    await this.checkTitle(
      this.page,
      data.buildProfileTitle(this.copyName),
      undefined,
      data.steps.title,
    );
    await this.checkText(
      this.lastBreadcrumb,
      data.buildExactPattern(this.copyName),
      data.steps.lastCrumb,
    );
    await this.checkVisibility(this.profileInfoBlock, data.steps.infoBlock);
  }

  /**
   * Проверяет пункт 1.2: крошки "Configurations" › конфигурация › "ECU Profiles" › профиль со ссылками
   * на пройденный путь.
   * @param expectedResult Текст пункта 1.2 для итогового шага.
   */
  async checkBreadcrumbs(expectedResult: string): Promise<void> {
    const crumbs = data.buildBreadcrumbs(this.configId, this.customConfigName, this.copyName);
    for (const [index, link] of crumbs.links.entries())
      await this.checkAttribute(
        this.breadcrumbItems.nth(index),
        'href',
        link,
        {},
        data.steps.crumbLinks,
      );
    for (const [index, text] of crumbs.texts.entries())
      await this.checkText(
        this.breadcrumbItems.nth(index).locator(data.selectors.crumbTitle),
        text,
        `1.2 Хлебная крошка ${index + 1}: ${text.source}`,
      );
    await this.checkElementCount(this.breadcrumbItems, crumbs.texts.length, expectedResult);
  }

  /**
   * Сценарий AA-900647-001: имя профиля на вкладке "ECU PROFILES" конфигурации открывает страницу
   * выбранного профиля (1.1), крошки соответствуют переходу от конфигурации к профилю (1.2).
   * @param fixtures Открытая вкладка "ECU PROFILES" своей custom-конфигурации и текст пункта 1.2.
   */
  static async checkProfileNameOpensProfilePage({
    configurationProfileLinkPage: page,
    expectedResult,
  }: ConfigurationProfileLinkFixtures): Promise<void> {
    // Шаг 1: нажать имя профиля в таблице.
    await page.openCopyProfile();
    // 1.1: открыта страница выбранного ECU-профиля с его именем.
    await page.checkProfilePageOpened();
    // 1.2: хлебные крошки соответствуют переходу от конфигурации к профилю.
    await page.checkBreadcrumbs(expectedResult);
  }
}
