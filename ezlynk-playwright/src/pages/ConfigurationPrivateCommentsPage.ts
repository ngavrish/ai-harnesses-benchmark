import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.js';
import { CONFIGURATION_PRIVATE_COMMENTS as data } from '../testdata/configurationPrivateComments.js';
import { ConfigurationMainInfoPage } from './ConfigurationMainInfoPage.js';

type ConfigurationPrivateCommentsFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationPrivateCommentsFixtures.js').test>[2]
>[0];

/**
 * Блок "PRIVATE COMMENTS" вкладки "MAIN INFO" своей custom-конфигурации техника A (AA-900639-001):
 * добавление и редактирование комментария. Preconditions создают свою Custom ECM-конфигурацию,
 * Cleanup очищает комментарий и удаляет её.
 */
export class ConfigurationPrivateCommentsPage extends ConfigurationMainInfoPage {
  /** Адрес вкладки "MAIN INFO" своей конфигурации (для Cleanup). */
  private mainInfoAddress: string | undefined;
  /** Комментарий был сохранён хотя бы раз — Cleanup должен его очистить. */
  private commentSaved = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Находит блок "PRIVATE COMMENTS".
   * @returns Локатор блока.
   */
  get commentsPanel(): Locator {
    return this.findPanel(data.panelTitle);
  }

  /**
   * Находит поле комментария.
   * @returns Локатор поля.
   */
  get commentField(): Locator {
    return this.commentsPanel.locator(data.selectors.field);
  }

  /**
   * Находит отображаемый текст комментария.
   * @returns Локатор текста.
   */
  get commentPreview(): Locator {
    return this.commentsPanel.locator(data.selectors.preview);
  }

  /**
   * Preconditions: открывает вкладку "MAIN INFO" своей конфигурации и запоминает её адрес.
   */
  async openOwnMainInfo(): Promise<void> {
    await this.openMainInfo(this.customConfigName);
    await this.waitFor(this.commentsPanel);
    this.mainInfoAddress = this.page.url();
  }

  /**
   * Нажимает значок карандаша в блоке "PRIVATE COMMENTS".
   */
  async clickEditComment(): Promise<void> {
    await this.click(this.commentsPanel.locator(data.selectors.editButton));
  }

  /**
   * Вводит текст в поле комментария (заменяя прежний).
   * @param text Текст комментария.
   */
  async fillComment(text: string): Promise<void> {
    await this.fill(this.commentField, text);
  }

  /**
   * Нажимает кнопку с галочкой и дожидается ответа сохранения комментария.
   */
  async saveComment(): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() !== 'GET' && response.url().includes(data.api.prefix),
      { timeout: data.saveTimeoutMs },
    );
    await this.click(this.commentsPanel.locator(data.selectors.saveButton));
    await test.step(`Дождаться сохранения комментария [имя=${this.customConfigName}]`, async () => {
      const response = await saved;
      this.commentSaved = true;
      await this.checkEqual(response.ok(), true, 'комментарий сохранён');
    });
  }

  /**
   * Cleanup: карандаш, удалить весь текст, галочка (только если комментарий сохранялся).
   */
  async clearComment(): Promise<void> {
    const address = this.mainInfoAddress;
    if (!this.commentSaved || address === undefined) return;
    await this.openRoute(new URL(address).pathname);
    await test.step(`Дождаться вкладки MAIN INFO [имя=${this.customConfigName}]`, () =>
      this.page.waitForURL(mainInfo.mainInfoUrl));
    await this.waitFor(this.commentPreview);
    await this.clickEditComment();
    await this.fillComment('');
    await this.saveComment();
    this.commentSaved = false;
  }

  /**
   * Сценарий AA-900639-001: ввод комментария (1.1, 2.1), сохранение (3.1), редактирование (4.1, 5.1)
   * и сохранение нового текста (6.1).
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 6.1.
   */
  static async checkPrivateCommentSaved({
    configurationPrivateCommentsPage: page,
    expectedResult,
  }: ConfigurationPrivateCommentsFixtures): Promise<void> {
    const { initial, edited } = data.texts;
    // Шаг 1: карандаш — 1.1 поле доступно для ввода.
    await page.clickEditComment();
    await page.checkEditable(page.commentField, {}, data.steps.firstEdit);
    // Шаг 2: ввести текст — 2.1 поле содержит его.
    await page.fillComment(initial);
    await page.checkValue(page.commentField, initial, data.steps.initialValue);
    // Шаг 3: галочка — 3.1 блок показывает текст.
    await page.saveComment();
    await page.checkText(page.commentPreview, initial, data.steps.initialShown);
    // Шаг 4: карандаш — 4.1 поле доступно для ввода.
    await page.clickEditComment();
    await page.checkEditable(page.commentField, {}, data.steps.secondEdit);
    // Шаг 5: заменить текст — 5.1 поле содержит новый текст.
    await page.fillComment(edited);
    await page.checkValue(page.commentField, edited, data.steps.editedValue);
    // Шаг 6: галочка — 6.1 блок показывает новый текст.
    await page.saveComment();
    await page.checkText(page.commentPreview, edited, expectedResult);
  }
}
