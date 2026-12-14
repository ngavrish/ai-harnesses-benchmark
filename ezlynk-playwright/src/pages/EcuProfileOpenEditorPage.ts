import { test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_OPEN_EDITOR as data } from '../testdata/ecuProfileOpenEditor.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.js';

type OpenEditorFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOpenEditorFixtures.js').test>[2]
>[0];

/** Раздел "ECU Profiles": кнопка "Open ECU Editor" и пустой ECU Editor в новой вкладке. */
export class EcuProfileOpenEditorPage extends EcuProfileTabCountersPage {
  /**
   * Находит кнопку "Open ECU Editor" страницы "ECU Profiles".
   * @returns Локатор кнопки.
   */
  get openEditorButton(): Locator {
    return this.page
      .locator('app-ecu-editor-button app-button')
      .filter({ hasText: data.buttonText });
  }

  /**
   * Находит плейсхолдер пустого ECU Editor на странице редактора.
   * @param editor Вкладка ECU Editor.
   * @returns Локатор текста плейсхолдера.
   */
  static findPlaceholder(editor: Page): Locator {
    return editor.locator('.ecu-editor-container .map-invite-container p.invite');
  }

  /**
   * Выполняет Preconditions: вход техником A и стартовая страница "ECU Profiles" (вкладка PUBLIC).
   */
  async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    await this.waitFor(this.openEditorButton);
  }

  /**
   * Нажимает "Open ECU Editor" и ждёт новую вкладку браузера.
   * @returns Новая вкладка либо null, если вкладка не открылась (проверяется в пункте 1.1).
   */
  async openEditor(): Promise<Page | null> {
    const newTab = this.page
      .context()
      .waitForEvent('page', { timeout: data.newTabTimeoutMs })
      .catch(() => null);
    await this.click(this.openEditorButton);
    return test.step(`Дождаться новой вкладки браузера [таймаут=${data.newTabTimeoutMs}]`, () =>
      newTab);
  }

  /**
   * Дожидается отрисовки ECU Editor в новой вкладке: стенд грузит страницу редактора до 2 минут.
   * @param editor Вкладка ECU Editor.
   */
  async waitForEditor(editor: Page): Promise<void> {
    await test.step(`Дождаться загрузки ECU Editor [таймаут=${data.loadTimeoutMs}]`, async () => {
      await editor
        .locator('.ecu-editor-container')
        .waitFor({ state: 'attached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Выполняет Cleanup: закрывает все вкладки, кроме исходной (вкладку ECU Editor).
   */
  async closeEditorTabs(): Promise<void> {
    await test.step(`Закрыть вкладку ECU Editor [адрес=${data.editorUrl}]`, async () => {
      for (const tab of this.page.context().pages())
        if (tab !== this.page && !tab.isClosed()) await tab.close();
    });
  }

  /**
   * Сценарий AA-900263-001: "Open ECU Editor" открывает пустой ECU Editor в новой вкладке.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOpenEditorButton({
    openEditorPage: page,
    expectedResult,
  }: OpenEditorFixtures): Promise<void> {
    // Шаг 1: нажать "Open ECU Editor".
    const editor = await page.openEditor();
    await page.checkEqual(editor !== null, true, 'новая вкладка открылась', data.expected.newTab);
    if (!editor) return;
    await page.waitForEditor(editor);
    await page.checkUrl(editor, data.editorUrl, {}, data.expected.newTab);
    await page.checkTitle(editor, data.editorTitle, 'вкладка ECU Editor', data.expected.newTab);
    await page.checkUrl(page.page, data.profilesUrl, {}, data.expected.newTab);

    await page.checkText(
      EcuProfileOpenEditorPage.findPlaceholder(editor),
      data.placeholder,
      expectedResult,
    );
  }
}
