import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_EMPTY_PLACEHOLDER as data } from '../testdata/ecuProfileCanEmptyPlaceholder.js';
import { EcuProfileCanCommandPageRemovePage } from './EcuProfileCanCommandPageRemovePage.w7.js';

type CanEmptyPlaceholderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanEmptyPlaceholderFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Пустая вкладка CAN-команд (AA-900371-001): собственная публичная копия "AA-900371 CAN" без CAN-команд,
 * вкладка "CAN COMMANDS (0)" с плейсхолдером "CAN commands list is empty" и уборка копии.
 */
export class EcuProfileCanEmptyPlaceholderPage extends EcuProfileCanCommandPageRemovePage {
  /** Id копии "AA-900371 CAN" этого прогона. */
  emptyProfileId: number | undefined;

  /** Копия опубликована: лежит в корне Cal ID на вкладке PUBLIC, иначе — на DRAFT. */
  emptyProfilePublished = false;

  /** Время последнего клика кнопки визарда публикации (performance.now() в браузере). */
  private publishClickAt = 0;

  /**
   * Находит таблицу вкладки CAN-команд.
   * @returns Локатор компонента таблицы.
   */
  get canCommandsTable(): Locator {
    return this.page.locator('app-table');
  }

  /**
   * Находит строки заголовка и данных таблицы CAN-команд.
   * @returns Локатор строк таблицы.
   */
  get canTableRows(): Locator {
    return this.canCommandsTable.locator('app-table-header-row, app-table-body-row');
  }

  /**
   * Находит заголовок плейсхолдера пустой таблицы CAN-команд.
   * @returns Локатор заголовка плейсхолдера.
   */
  get emptyPlaceholderTitle(): Locator {
    return this.canCommandsTable.locator('app-table-empty-placeholder h4');
  }

  /**
   * Возвращает путь папки Cal ID, где сейчас лежит копия: PUBLIC после публикации, DRAFT до неё.
   * @returns Путь маршрута вкладки INFO копии.
   */
  get emptyProfileInfoRoute(): string {
    const folder = this.emptyProfilePublished ? data.routes.publicFolder : data.routes.draftFolder;
    return `${folder}/profile/${this.emptyProfileId}/info`;
  }

  /**
   * Нажимает кнопку шага визарда публикации, выдержав задержку app-button после предыдущего клика.
   * @param text Текст кнопки ("Next", "Publish").
   */
  async clickPublishButton(text: string): Promise<void> {
    const since = this.publishClickAt;
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ start, delay }) => performance.now() - start >= delay, {
        start: since,
        delay: data.buttonClickDelayMs,
      });
    });
    await this.click(
      this.publishStep.locator('app-button').filter({ hasText: formatExactText(text) }),
    );
    this.publishClickAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Копирует исходный профиль с его вкладки INFO: 3dot → "Copy" → имя → снять "Open in editor" → "Create" → "OK".
   * @param sourceId Id исходного профиля "AAT-REAL ECMTCM public".
   */
  async copySourceForEmptyTab(sourceId: number): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/info`);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startCaseResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.createButton));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    this.emptyProfileId = ((await response.json()) as { id: number }).id;
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Публикует копию в корень Cal ID: 3dot INFO → "Publish" → "Next" → "Publish".
   */
  async publishEmptyProfile(): Promise<void> {
    await this.openRoute(this.emptyProfileInfoRoute);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.publishOption));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.selectFolderTitle,
    );
    await this.waitFor(this.publishStep.locator('app-tree .item.root.selected'));
    this.publishClickAt = 0;
    await this.clickPublishButton(data.nextButton);
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.confirmPublishingTitle,
    );
    const published = this.startCaseResponseWait(
      'POST',
      `${data.api.publishProfile}${this.emptyProfileId}/Publish`,
    );
    await this.clickPublishButton(data.publishOption);
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    this.emptyProfilePublished = true;
    await this.waitFor(this.publishWizard, 'detached');
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии и принимает "Disclaimer", если стенд его показал.
   */
  async openEmptyProfileCanTab(): Promise<void> {
    await this.click(this.canCommandsTab);
    await this.confirmDisclaimerIfShown();
    await this.checkUrl(
      this.page,
      new RegExp(`/profile/${this.emptyProfileId}/can-commands(\\?.*)?$`),
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, публичная копия "AA-900371 CAN" без CAN-команд,
   * стартовая страница — её вкладка INFO.
   */
  async prepareCanEmptyPlaceholderCase(): Promise<void> {
    await this.logIn();
    const sourceId = await this.findSourceProfileId();
    await this.copySourceForEmptyTab(sourceId);
    await this.publishEmptyProfile();
    await this.openRoute(this.emptyProfileInfoRoute);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.openEmptyProfileCanTab();
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
    // Копия должна быть без CAN-команд: перенесённые из источника команды удаляются.
    while ((await this.canCommandRows.count()) > 0) {
      await this.removeCommandRow(this.canCommandRows.first());
    }
    await this.openRoute(this.emptyProfileInfoRoute);
    await this.checkText(this.activeProfileTab, data.infoTabText);
  }

  /**
   * Cleanup: удаляет копию "AA-900371 CAN" этого прогона: 3dot INFO → "Delete" → "Delete" в "DELETE 1 ITEM".
   */
  async deleteEmptyProfile(): Promise<void> {
    if (this.emptyProfileId === undefined) return;
    await this.openRoute(this.emptyProfileInfoRoute);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.deleteOption));
    const deleted = this.startCaseResponseWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteButton));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
    this.emptyProfileId = undefined;
  }

  /**
   * Сценарий AA-900371-001: со вкладки INFO публичного профиля без CAN-команд открывается вкладка
   * "CAN COMMANDS (0)", где вместо таблицы показан плейсхолдер "CAN commands list is empty".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanEmptyPlaceholder({
    canEmptyPlaceholderPage: page,
    expectedResult,
  }: CanEmptyPlaceholderFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "CAN COMMANDS (0)".
    await page.checkText(page.canCommandsTab, data.emptyCanTabText);
    await page.openEmptyProfileCanTab();

    // Проверка 1.1: открыта вкладка "CAN COMMANDS (0)" выбранного профиля.
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.emptyProfileId}/can-commands(\\?.*)?$`),
      {},
      data.expected.canTabOpened,
    );
    await page.checkText(page.activeProfileTab, data.emptyCanTabText, data.expected.canTabOpened);

    // Проверка 1.2: таблицы (заголовка и строк) нет, вместо неё — плейсхолдер "CAN commands list is empty".
    await page.checkElementCount(page.canTableRows, 0, data.expected.placeholderShown);
    await page.checkText(page.emptyPlaceholderTitle, data.placeholderText, expectedResult);
  }
}
