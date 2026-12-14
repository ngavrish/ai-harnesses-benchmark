import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_ECU_PROFILES as data } from '../testdata/configurationEcuProfiles.js';
import { isRunName } from '../testdata/runData.js';
import { ConfigurationMainInfoPage } from './ConfigurationMainInfoPage.js';

type ConfigurationEcuProfilesFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationEcuProfilesFixtures.js').test>[2]
>[0];

/**
 * Вкладка "ECU PROFILES" страницы конфигурации техника A (AA-900643-001); Preconditions создают свою
 * Custom ECM-конфигурацию и черновую копию профиля на ней, Cleanup удаляет копию и конфигурацию.
 */
export class ConfigurationEcuProfilesPage extends ConfigurationMainInfoPage {
  /** Имя своей черновой копии профиля с меткой прогона. */
  readonly copyName: string;
  /** Идентификатор своей черновой копии (для Cleanup). */
  protected copyId: number | undefined;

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
    super(page, attempt, customConfigName);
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
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация, черновая копия "AAT-REAL pub 5",
   * переключение ECM копии на свою конфигурацию и открытие "MAIN INFO" конфигурации.
   */
  async prepareEcuProfilesCase(): Promise<void> {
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
    await this.openMainInfo(this.customConfigName);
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
   * Cleanup: удаляет свою черновую копию (только имя с меткой прогона) из корня DRAFT Cal ID.
   */
  async deleteCaseCopy(): Promise<void> {
    const id = this.copyId;
    if (id === undefined || !isRunName(this.copyName)) return;
    const creator = this.configCreator.creator;
    await creator.openFolder('draft');
    await creator.deleteProfileRow(creator.getProfileRowById(id));
    this.copyId = undefined;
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
