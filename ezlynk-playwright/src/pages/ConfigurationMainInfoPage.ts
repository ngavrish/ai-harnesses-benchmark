import { test, type Locator, type Page } from '@playwright/test';
import {
  CONFIGURATION_MAIN_INFO as data,
  type ExpectedMainInfo,
} from '../testdata/configurationMainInfo.js';
import { ConfigurationRowContentPage } from './ConfigurationRowContentPage.js';

type ConfigurationMainInfoFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationMainInfoFixtures.js').test>[2]
>[0];

/**
 * Вкладка "MAIN INFO" страницы конфигурации техника A (AA-900635-001): модуль, "Uploaded", "Type",
 * имя файла и связанные Cal ID; Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
 */
export class ConfigurationMainInfoPage extends ConfigurationRowContentPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   * @param customConfigName Имя своей конфигурации с меткой прогона; по умолчанию — имя кейса AA-900635.
   */
  constructor(
    page: Page,
    attempt: number,
    customConfigName: string = data.buildCustomConfigName(attempt),
  ) {
    super(page, attempt, customConfigName);
  }

  /**
   * Находит панель страницы конфигурации по заголовку.
   * @param title Заголовок панели.
   * @returns Локатор панели.
   */
  findPanel(title: RegExp): Locator {
    return this.page.locator(data.selectors.panel).filter({
      has: this.page.locator(data.selectors.panelHeader, { hasText: title }),
    });
  }

  /**
   * Находит панель "CONFIGURATION INFO".
   * @returns Локатор панели.
   */
  get configurationInfoPanel(): Locator {
    return this.findPanel(data.panelTitles.configurationInfo);
  }

  /**
   * Находит панель "LINKED CAL IDS".
   * @returns Локатор панели.
   */
  get linkedCalIdsPanel(): Locator {
    return this.findPanel(data.panelTitles.linkedCalIds);
  }

  /**
   * Открывает список "Configurations" и дожидается первой порции строк.
   */
  async openConfigurationsList(): Promise<void> {
    const firstPage = this.trackConfigurationsPage(0);
    await this.openRoute(data.routes.configurations);
    await this.waitForListLoaded(data.api.configurations, firstPage);
    const body = (await (await firstPage).json()) as { countTotal: number };
    this.totalCount = body.countTotal;
  }

  /**
   * Открывает вкладку "MAIN INFO" конфигурации: клик по имени в списке "Configurations", затем вкладка.
   * @param name Имя конфигурации.
   */
  async openMainInfo(name: string): Promise<void> {
    const row = await this.scrollToConfiguration(name);
    await this.click(row.first().locator('.name-cell-title'));
    await test.step(`Дождаться страницы конфигурации [имя=${name}]`, () =>
      this.page.waitForURL(data.configPageUrl));
    await this.waitFor(
      this.page.locator(data.selectors.lastCrumb).filter({ hasText: data.buildExactPattern(name) }),
    );
    await this.click(this.page.locator(data.selectors.tab).filter({ hasText: data.mainInfoTab }));
    await test.step(`Дождаться вкладки MAIN INFO [имя=${name}]`, () =>
      this.page.waitForURL(data.mainInfoUrl));
    await this.waitFor(this.configurationInfoPanel);
  }

  /**
   * Проверяет сведения блока "CONFIGURATION INFO" и "LINKED CAL IDS" открытой конфигурации.
   * @param info Ожидаемые сведения конфигурации.
   */
  async checkConfigurationInfo(info: ExpectedMainInfo): Promise<void> {
    const panel = this.configurationInfoPanel;
    await this.checkText(
      panel.locator(data.selectors.moduleBadge),
      data.buildExactPattern(info.module),
      data.buildInfoStep('module', info),
    );
    await this.checkText(
      panel.locator(data.selectors.uploaded),
      data.uploadedPattern,
      data.buildInfoStep('uploaded', info),
    );
    await this.checkText(
      panel.locator(data.selectors.typeLabel),
      data.buildExactPattern(data.typeLabel),
      data.buildInfoStep('typeLabel', info),
    );
    await this.checkText(
      panel.locator(data.selectors.typeBadge),
      data.buildExactPattern(info.type),
      data.buildInfoStep('type', info),
    );
    await this.checkVisibility(this.linkedCalIdsPanel, data.buildInfoStep('calIdsHeader', info));
    await this.checkVisibility(
      this.linkedCalIdsPanel
        .locator(data.selectors.calIdItem)
        .filter({ hasText: data.buildExactPattern(info.calId) }),
      data.buildInfoStep('calId', info),
    );
  }

  /**
   * Проверяет имя файла открытой конфигурации: для custom/extended — отображается, для default — нет.
   * @param info Ожидаемые сведения конфигурации.
   * @param expectedResult Текст пункта для шага; по умолчанию — название шага из данных кейса.
   */
  async checkFileName(info: ExpectedMainInfo, expectedResult?: string): Promise<void> {
    const fileName = this.configurationInfoPanel.locator(data.selectors.fileName);
    const step = expectedResult ?? data.buildInfoStep('fileName', info);
    if (info.fileName === null) {
      await this.checkElementCount(fileName, 0, step);
      return;
    }
    await this.checkText(fileName, data.buildExactPattern(info.fileName), step);
  }

  /**
   * Сценарий AA-900635-001: "MAIN INFO" custom-конфигурации (1.1, 1.2), затем extended и default (2.1).
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 2.1.
   */
  static async checkConfigurationMainInfo({
    configurationMainInfoPage: page,
    expectedResult,
  }: ConfigurationMainInfoFixtures): Promise<void> {
    const [custom, extended, defaultEcm] = data.buildExpectedInfos(page.customConfigName);
    if (!custom || !extended || !defaultEcm) throw new Error('Не заданы конфигурации кейса');
    // Шаг 1: сведения custom-конфигурации — 1.1 (блоки) и 1.2 (имя файла).
    await page.checkConfigurationInfo(custom);
    await page.checkFileName(custom);
    // Шаг 2: "MAIN INFO" extended-конфигурации — 2.1.
    await page.openConfigurationsList();
    await page.openMainInfo(extended.name);
    await page.checkConfigurationInfo(extended);
    await page.checkFileName(extended);
    // Шаг 2: "MAIN INFO" default-конфигурации — 2.1, имени файла нет.
    await page.openConfigurationsList();
    await page.openMainInfo(defaultEcm.name);
    await page.checkConfigurationInfo(defaultEcm);
    await page.checkElementCount(
      page.configurationInfoPanel.locator(data.selectors.fileName),
      0,
      expectedResult,
    );
  }
}
