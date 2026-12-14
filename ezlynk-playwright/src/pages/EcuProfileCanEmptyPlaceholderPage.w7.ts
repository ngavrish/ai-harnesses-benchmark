import { test, type Locator, type Page, type Response } from '@playwright/test';
import { expect } from '../uiFixtures.w7-1.js';
import { ECU_PROFILE_CAN_EMPTY_PLACEHOLDER as data } from '../testdata/ecuProfileCanEmptyPlaceholder.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type CanEmptyPlaceholderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanEmptyPlaceholderFixtures.w7.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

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
 * Все данные берутся с экрана: исходный профиль ищется прокруткой своей папки, id — из атрибута test-id
 * строки или из ответа стенда на действие, отправленного самим приложением.
 */
export class EcuProfileCanEmptyPlaceholderPage extends EcuProfileBinaryDownloadPage {
  /** Id копии "AA-900371 CAN" этого прогона. */
  emptyProfileId: number | undefined;

  /** Копия опубликована: лежит в корне Cal ID на вкладке PUBLIC, иначе — на DRAFT. */
  emptyProfilePublished = false;

  /** Время последнего клика кнопки визарда публикации (performance.now() в браузере). */
  private publishClickAt = 0;

  /**
   * Находит строки таблицы папки Cal ID или вкладки профиля.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки исходного профиля "AAT-REAL ECMTCM public" по имени в таблице папки.
   * @returns Локатор строк с точным именем профиля.
   */
  get sourceRowsByName(): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.sourceProfileName),
      }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку 3dot панели действий вкладки INFO профиля.
   * @returns Локатор кнопки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит поле "ECU Profile name" окна Copy.
   * @returns Локатор поля ввода.
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна копирования.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит содержимое окна "PROFILE CREATED".
   * @returns Локатор содержимого информационного окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит визард публикации.
   * @returns Локатор компонента визарда.
   */
  get publishWizard(): Locator {
    return this.page.locator('app-move-to-public-modal');
  }

  /**
   * Находит видимый шаг визарда публикации.
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.publishWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит активную вкладку профиля.
   * @returns Локатор активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит вкладку "CAN COMMANDS" профиля.
   * @returns Локатор ссылки вкладки.
   */
  get canCommandsTab(): Locator {
    return this.page.locator('a.tab[href$="/can-commands"]');
  }

  /**
   * Находит кнопку "Accept" окна "Disclaimer" вкладки CAN-команд.
   * @returns Локатор кнопки Accept.
   */
  get disclaimerAcceptButton(): Locator {
    return this.getModalButton('app-disclaimer-modal', 'Accept');
  }

  /**
   * Находит кнопку "+ Add command" вкладки CAN-команд.
   * @returns Локатор кнопки добавления CAN-команды.
   */
  get addCommandButton(): Locator {
    return this.page.locator('app-button-icon.add-command-button');
  }

  /**
   * Находит кнопку "Delete" окна "Confirm removal".
   * @returns Локатор кнопки.
   */
  get confirmRemovalDeleteButton(): Locator {
    return this.getModalButton('app-delete-modal', data.deleteButton);
  }

  /**
   * Находит таблицу вкладки CAN-команд.
   * @returns Локатор компонента таблицы.
   */
  get canCommandsTable(): Locator {
    return this.page.locator('app-table');
  }

  /**
   * Находит строки данных таблицы CAN-команд.
   * @returns Локатор строк таблицы.
   */
  get canCommandRows(): Locator {
    return this.canCommandsTable.locator('app-table-body-row');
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
   * Начинает ждать ответ стенда на запрос, который отправит само приложение, до действия.
   * @param method HTTP-метод запроса.
   * @param prefix Начало пути запроса.
   * @returns Функция, дожидающаяся ответа в отдельном шаге отчёта.
   */
  startCaseResponseWait(method: string, prefix: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${prefix}]`, () => pending);
  }

  /**
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.tableRows;
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.rowPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: ProfileFolder, row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${route}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в папке ${data.calId} (${folder}): ${row}`);
  }

  /**
   * Читает id профиля из атрибута test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
  }

  /**
   * Находит строку "AAT-REAL ECMTCM public" в папке Cal ID на PUBLIC и читает id профиля с экрана.
   * @returns Id исходного профиля.
   */
  async findSourceProfileId(): Promise<number> {
    await this.openFolderAtRow('public', this.sourceRowsByName);
    await this.checkElementCount(this.sourceRowsByName, 1);
    return this.readRowProfileId(this.sourceRowsByName);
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
   * Принимает окно "Disclaimer", если оно появилось перед вкладкой CAN-команд.
   */
  async confirmDisclaimerIfShown(): Promise<void> {
    await this.waitFor(this.disclaimerAcceptButton.or(this.addCommandButton));
    if (await this.disclaimerAcceptButton.isVisible()) {
      await this.click(this.disclaimerAcceptButton);
      await this.waitFor(this.addCommandButton);
    }
    await this.checkUrl(this.page, /\/can-commands/);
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
   * Читает число из названия активной вкладки "CAN COMMANDS (Y)".
   * @returns Число Y.
   */
  async readCanTabCount(): Promise<number> {
    await this.checkText(this.activeProfileTab, data.canTabText);
    return test.step(`Прочитать число вкладки [локатор=${this.activeProfileTab}]`, async () => {
      const text = await this.activeProfileTab.innerText();
      return Number(data.canTabText.exec(text)?.[1]);
    });
  }

  /**
   * Удаляет строку CAN-команды: 3dot строки → "Remove CAN command" → "Delete" в "Confirm removal".
   * @param row Строка команды.
   */
  async removeCommandRow(row: Locator): Promise<void> {
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.removeCommandOption));
    const removed = this.startCaseResponseWait('DELETE', data.api.canCommands);
    await this.click(this.confirmRemovalDeleteButton);
    const response = await removed();
    await this.checkEqual(response.ok(), true, 'удаление CAN-команды принято стендом');
    await this.waitFor(row, 'detached');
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
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param page Страница сессии владельца.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(page: Page, id: number): Promise<void> {
    const menuButton = page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['public', 'draft'] as const) {
      const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
      const path = `${route}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        page.goto(new URL(path, page.url()).href, { timeout: data.appLoadTimeoutMs }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.appLoadTimeoutMs }).then(() => true),
        page.waitForURL(/\/wp\/notFound/, { timeout: data.appLoadTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(this.getMenuItem(data.deleteOption));
      const deleted = this.startCaseResponseWait('DELETE', data.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteButton));
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Cleanup: удаляет копию "AA-900371 CAN", созданную этим прогоном, по её id через UI.
   */
  async deleteEmptyProfile(): Promise<void> {
    if (this.emptyProfileId === undefined || this.page.isClosed()) return;
    await this.deleteOwnProfileById(this.page, this.emptyProfileId);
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
