import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_CAL_ID_LINK as data } from '../testdata/configurationCalIdLink.js';
import {
  CONFIGURATION_CAL_ID_UNLINK as wizard,
  type UnlinkConfigType,
} from '../testdata/configurationCalIdUnlink.js';
import { ConfigurationCalIdUnlinkPage } from './ConfigurationCalIdUnlinkPage.js';

type ConfigurationCalIdLinkFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationCalIdLinkFixtures.js').test>[2]
>[0];

/**
 * Создание связи Cal ID у custom- и extended-конфигурации техника A (AA-900642-001): визард "Link Cal IDs"
 * выбирает Cal ID, после подтверждения блок "LINKED CAL IDS" показывает его. Preconditions создают свои
 * Custom ECM и Extended ECM и снимают у них связь с Cal ID кейса, Cleanup удаляет конфигурации.
 */
export class ConfigurationCalIdLinkPage extends ConfigurationCalIdUnlinkPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих конфигураций.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildConfigName);
  }

  /**
   * Находит Cal ID кейса в списке "Cal IDs that will be linked" шага подтверждения.
   * @returns Локатор элемента списка.
   */
  get queuedLinkCalId(): Locator {
    return this.linkStep
      .locator(data.selectors.toLinkBlock)
      .locator('.linked-cal-id-list__item')
      .filter({ hasText: wizard.calIdPattern });
  }

  /**
   * Находит визард "Link Cal IDs" целиком (все шаги).
   * @returns Локатор визарда.
   */
  get linkWizard(): Locator {
    return this.page.locator(wizard.selectors.wizard);
  }

  /**
   * Открывает вкладку "MAIN INFO" своей конфигурации, у которой Cal ID кейса уже отвязан.
   * @param type Тип конфигурации: custom или extended.
   */
  async openUnlinkedConfigMainInfo(type: UnlinkConfigType): Promise<void> {
    await this.openConfigurationsList();
    await this.openMainInfo(type === 'custom' ? this.customConfigName : this.extendedConfigName);
    await this.waitFor(this.linkedCalIdsPanel);
    await this.checkElementCount(this.linkedCaseCalId, 0);
    await this.checkElementCount(this.linkWizard, 0);
  }

  /**
   * Preconditions: прогрев, вход техником A, свои Custom ECM и Extended ECM с Cal ID кейса; затем связь с
   * Cal ID снимается у обеих (его нет в их списках) и открывается "MAIN INFO" custom-конфигурации.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    for (const type of ['extended', 'custom'] as const) {
      await this.openOwnConfigMainInfo(type);
      await this.unlinkCaseCalId(type);
      await this.checkElementCount(this.linkedCaseCalId, 0);
    }
    await this.openUnlinkedConfigMainInfo('custom');
  }

  /**
   * Шаги 1 и 4: нажимает "Link Cal IDs" в меню блока "LINKED CAL IDS" и проверяет шаг "1. LINK CAL IDS".
   * @param expectedResult Текст пункта 1.1 или 4.1.
   */
  async openLinkWizard(expectedResult: string): Promise<void> {
    await this.openLinkCalIdsWizard();
    await this.checkText(
      this.linkStep.locator(wizard.selectors.stepTitle),
      wizard.selectStepTitle,
      expectedResult,
    );
    await this.recordStepShown();
  }

  /**
   * Шаги 2 и 5: выбирает Cal ID кейса, нажимает "Next", затем "Confirm" на шаге "2. CONFIRM UPDATE" и
   * дожидается ответа стенда и обновления конфигурации.
   * @param type Тип конфигурации (для названий шагов отчёта).
   */
  async createCaseCalIdLink(type: UnlinkConfigType): Promise<void> {
    const id = this.readOpenConfigId();
    await this.waitFor(this.caseCalIdRow);
    await this.checkElementCount(this.caseCalIdRow.and(this.page.locator('li.preselected')), 0);
    await this.clickStepButton(this.caseCalIdRow.locator(wizard.selectors.calIdRowItem));
    await this.checkClass(this.caseCalIdRow, data.selectedClass);
    await this.clickStepButton(this.linkStep.locator(wizard.selectors.nextButton));
    await this.checkText(
      this.linkStep.locator(wizard.selectors.stepTitle),
      wizard.confirmStepTitle,
    );
    await this.recordStepShown();
    await this.checkText(this.linkStep.locator(data.selectors.toLinkCaption), data.toLinkCaption);
    await this.waitFor(this.queuedLinkCalId);
    const relinked = this.trackApiResponse('POST', wizard.api.buildRelink(id));
    const reloaded = this.trackApiResponse('GET', `/api/ecuMapConfigs/${id}`);
    await this.clickStepButton(this.linkStep.locator(wizard.selectors.nextButton));
    const response =
      await test.step(`Дождаться ответа стенда [путь=${wizard.api.buildRelink(id)}]`, () =>
        relinked);
    await this.checkEqual(response.ok(), true, `связь Cal ID ${data.calId} создана (${type})`);
    await test.step(`Дождаться обновления конфигурации [номер=${id}]`, () => reloaded);
    await this.waitFor(this.linkWizard, 'detached');
  }

  /**
   * Сценарий AA-900642-001: связь Cal ID у custom-конфигурации (1.1, 2.1), затем у extended (4.1, 5.1).
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 5.1.
   */
  static async checkCalIdLinkRefreshesLists({
    configurationCalIdLinkPage: page,
    expectedResult,
  }: ConfigurationCalIdLinkFixtures): Promise<void> {
    // Шаг 1: "Link Cal IDs" — 1.1.
    await page.openLinkWizard(data.expected.customWizard);
    // Шаг 2: выбрать Cal ID, "Next", "Confirm" — 2.1.
    await page.createCaseCalIdLink('custom');
    await page.checkElementCount(page.linkWizard, 0, data.expected.customClosed);
    await page.checkVisibility(page.linkedCaseCalId, data.expected.customLinked);
    // Шаг 3: открыть страницу extended-конфигурации.
    await page.openUnlinkedConfigMainInfo('extended');
    // Шаг 4: "Link Cal IDs" — 4.1.
    await page.openLinkWizard(data.expected.extendedWizard);
    // Шаг 5: выбрать Cal ID, "Next", "Confirm" — 5.1.
    await page.createCaseCalIdLink('extended');
    await page.checkElementCount(page.linkWizard, 0, data.expected.extendedClosed);
    await page.checkVisibility(page.linkedCaseCalId, expectedResult);
  }
}
