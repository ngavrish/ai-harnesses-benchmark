import { test, type Locator, type Page, type Response } from '@playwright/test';
import { expect } from '../uiFixtures.w7-1.js';
import { ECU_PROFILE_CAN_COMMAND_PAGE_REMOVE as data } from '../testdata/ecuProfileCanCommandPageRemove.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type CanCommandPageRemoveFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandPageRemoveFixtures.w7-1.js').test>[2]
>[0];

type CaseCommand = { name: string; description: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Удаление со страницы CAN-команды (AA-900402-001): собственная копия "AA-900402 CAN" с двумя командами,
 * страница команды "AA-900402 cmd 1", меню 3dot, окно "Confirm removal" и уборка команд и копии.
 * Все данные берутся с экрана: исходный профиль ищется прокруткой своей папки, id — из атрибута test-id
 * строки или из ответа стенда на действие, отправленного самим приложением.
 */
export class EcuProfileCanCommandPageRemovePage extends EcuProfileBinaryDownloadPage {
  /** Id копии "AA-900402 CAN" этого прогона. */
  pageRemoveProfileId: number | undefined;

  /** Id команды "AA-900402 cmd 1" из ответа стенда на сохранение. */
  removedCommandId: number | undefined;

  /** Время последнего клика кнопки визарда (performance.now() в браузере). */
  private lastWizardClickAt = 0;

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
   * Находит строки исходного профиля "AAT-REAL ECMTCM public" по имени в таблице папки.
   * @returns Локатор строк с точным именем профиля.
   */
  get sourceRowsByName(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.sourceProfileName),
      }),
    });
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
   * Находит визард создания CAN-команды.
   * @returns Локатор компонента визарда.
   */
  get commandWizard(): Locator {
    return this.page.locator('app-add-command-modal');
  }

  /**
   * Находит видимый шаг визарда CAN-команды.
   * @returns Локатор активного шага.
   */
  get activeWizardStep(): Locator {
    return this.commandWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда CAN-команды.
   * @returns Локатор заголовка шага.
   */
  get activeStepTitle(): Locator {
    return this.activeWizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Save").
   * @returns Локатор кнопки шага.
   */
  getStepButton(text: string): Locator {
    return this.activeWizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит компонент страницы CAN-команды.
   * @returns Локатор страницы команды.
   */
  get commandPage(): Locator {
    return this.page.locator('app-can-command');
  }

  /**
   * Находит меню 3dot панели действий страницы CAN-команды.
   * @returns Локатор контекстного меню.
   */
  get commandPageMenu(): Locator {
    return this.commandPage.locator('app-panel-action-bar-item app-context-menu');
  }

  /**
   * Находит опцию "Remove CAN command" в дропдауне меню 3dot страницы команды.
   * @returns Локатор пункта меню.
   */
  get removeCommandMenuItem(): Locator {
    return this.commandPageMenu
      .locator('app-context-menu-item')
      .filter({ hasText: formatExactText(data.removeCommandOption) });
  }

  /**
   * Находит окно "Confirm removal" (сам тег app-delete-modal не имеет размеров).
   * @returns Локатор окна модального.
   */
  get confirmRemovalModal(): Locator {
    return this.page.locator('app-delete-modal app-modal-responsive');
  }

  /**
   * Находит заголовок окна "Confirm removal".
   * @returns Локатор заголовка.
   */
  get confirmRemovalTitle(): Locator {
    return this.confirmRemovalModal.locator('.title-content .title');
  }

  /**
   * Находит кнопку "Delete" окна "Confirm removal".
   * @returns Локатор кнопки.
   */
  get confirmRemovalDeleteButton(): Locator {
    return this.getModalButton('app-delete-modal', data.deleteButton);
  }

  /**
   * Находит строки таблицы CAN-команд.
   * @returns Локатор строк таблицы.
   */
  get canCommandRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку CAN-команды по точному имени.
   * @param name Имя CAN-команды.
   * @returns Локатор строки таблицы.
   */
  findCommandRow(name: string): Locator {
    return this.canCommandRows.filter({
      has: this.page.locator('.text-cell', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит поле значения строки "Line 1" шага "2. Add command" по номеру столбца.
   * @param column Порядковый номер столбца значения (0 — Arb id).
   * @returns Локатор поля ввода.
   */
  findFirstLineInput(column: number): Locator {
    return this.activeWizardStep
      .locator('.line')
      .filter({ has: this.page.locator('.line-number-cell', { hasText: /^\s*Line 1\s*$/ }) })
      .locator('.line-value-cell app-hex-input input')
      .nth(column);
  }

  /**
   * Начинает ждать ответ стенда до действия: копирование, списки и удаление бывают дольше тайм-аута метода.
   * @param method HTTP-метод запроса.
   * @param prefix Начало пути запроса API.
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
   * Нажимает кнопку шага визарда, выдержав задержку app-button после предыдущего клика.
   * @param text Текст кнопки ("Next", "Save").
   */
  async clickWizardButton(text: string): Promise<void> {
    const since = this.lastWizardClickAt;
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ start, delay }) => performance.now() - start >= delay, {
        start: since,
        delay: data.buttonClickDelayMs,
      });
    });
    await this.click(this.getStepButton(text));
    this.lastWizardClickAt = await this.page.evaluate(() => performance.now());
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
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.page.locator('app-table-body-row');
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
  async openFolderAtRow(folder: 'public' | 'draft', row: Locator): Promise<void> {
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
   * Находит строку "AAT-REAL ECMTCM public" в папке Cal ID на PUBLIC и читает id профиля из test-id строки.
   * @returns Id исходного профиля.
   */
  async findSourceProfileId(): Promise<number> {
    await this.openFolderAtRow('public', this.sourceRowsByName);
    await this.checkElementCount(this.sourceRowsByName, 1);
    const testId = await this.getAttribute(this.sourceRowsByName, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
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
   * Копирует исходный профиль с его вкладки INFO: 3dot → "Copy" → имя → снять "Open in editor" → "Create" → "OK".
   * @param sourceId Id исходного профиля.
   */
  async copySourceForPageRemove(sourceId: number): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/info`);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startCaseResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    this.pageRemoveProfileId = ((await response.json()) as { id: number }).id;
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии; на стенде копия лежит в корне Cal ID на DRAFT.
   */
  async openCaseCanCommandsTab(): Promise<void> {
    await this.openRoute(`${data.routes.draftFolder}/profile/${this.pageRemoveProfileId}/info`);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.click(this.canCommandsTab);
    await this.confirmDisclaimerIfShown();
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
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
   * Создаёт CAN-команду визардом: NAME/DESCRIPTION → Next → Line 1 (Arb id, byte 1) → Next → интервал None → Save.
   * @param command Имя и описание команды.
   * @returns Id созданной команды.
   */
  async createPageRemoveCommand(command: CaseCommand): Promise<number> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactText(data.step1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), command.name);
    if (command.description) {
      await this.fill(
        this.activeWizardStep.locator('textarea[name="description"]'),
        command.description,
      );
    }
    this.lastWizardClickAt = 0;
    await this.clickWizardButton(data.nextButton);
    await this.checkText(this.activeStepTitle, formatExactText(data.step2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    const arbIdInput = this.findFirstLineInput(columns.indexOf(data.line.arbIdColumn));
    await this.fill(arbIdInput, data.line.arbId);
    await this.checkValue(arbIdInput, data.line.arbId);
    const byte1Input = this.findFirstLineInput(columns.indexOf(data.line.byte1Column));
    await this.fill(byte1Input, data.line.byte1);
    await this.checkValue(byte1Input, data.line.byte1);
    await this.clickWizardButton(data.nextButton);
    await this.checkText(this.activeStepTitle, formatExactText(data.step3Title));
    const saved = this.startCaseResponseWait(
      'POST',
      `${data.api.canCommands}${this.pageRemoveProfileId}`,
    );
    await this.clickWizardButton(data.saveButton);
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'создание CAN-команды принято стендом');
    await this.waitFor(this.commandWizard, 'detached');
    await this.checkVisibility(this.findCommandRow(command.name));
    return ((await response.json()) as { id: number }).id;
  }

  /**
   * Выполняет Preconditions: вход техником A, копия "AA-900402 CAN" без CAN-команд, команды
   * "AA-900402 cmd 1" и "AA-900402 cmd 2", стартовая страница — страница команды "AA-900402 cmd 1".
   */
  async prepareCanCommandPageRemoveCase(): Promise<void> {
    await this.logIn();
    const sourceId = await this.findSourceProfileId();
    await this.copySourceForPageRemove(sourceId);
    await this.openCaseCanCommandsTab();
    // Копия должна быть без CAN-команд: перенесённые из источника команды удаляются.
    while ((await this.canCommandRows.count()) > 0) {
      await this.removeCommandRow(this.canCommandRows.first());
    }
    await this.checkText(this.activeProfileTab, /^\s*can commands \(0\)\s*$/i);
    this.removedCommandId = await this.createPageRemoveCommand(data.commands.removed);
    await this.createPageRemoveCommand(data.commands.kept);
    await this.checkText(this.activeProfileTab, /^\s*can commands \(2\)\s*$/i);
    await this.checkElementCount(this.canCommandRows, 2);
    await this.click(
      this.findCommandRow(data.commands.removed.name).locator('.main-column .text-cell').first(),
    );
    await this.checkUrl(
      this.page,
      new RegExp(
        `/profile/${this.pageRemoveProfileId}/can-commands/${this.removedCommandId}(\\?.*)?$`,
      ),
    );
    await this.waitFor(this.commandPageMenu);
  }

  /**
   * Cleanup: удаляет оставшиеся команды кейса через 3dot → "Remove CAN command" → "Delete".
   */
  async removeCaseCommands(): Promise<void> {
    if (this.pageRemoveProfileId === undefined) return;
    if (await this.confirmRemovalModal.count()) {
      await this.click(this.getModalButton('app-delete-modal', 'Cancel'));
      await this.waitFor(this.confirmRemovalModal, 'detached');
    }
    await this.openCaseCanCommandsTab();
    for (const command of [data.commands.kept, data.commands.removed]) {
      const row = this.findCommandRow(command.name);
      if (await row.count()) await this.removeCommandRow(row);
    }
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
   * Cleanup: удаляет копию "AA-900402 CAN", созданную этим прогоном, по её id через UI.
   */
  async deleteCaseProfile(): Promise<void> {
    if (this.pageRemoveProfileId === undefined || this.page.isClosed()) return;
    await this.deleteOwnProfileById(this.page, this.pageRemoveProfileId);
    this.pageRemoveProfileId = undefined;
  }

  /**
   * Сценарий AA-900402-001: 3dot страницы команды → "Remove CAN command" → "Delete" возвращает к вкладке
   * "CAN COMMANDS (1)" профиля, где нет "AA-900402 cmd 1", а "AA-900402 cmd 2" осталась.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandPageRemove({
    canCommandPageRemovePage: page,
    expectedResult,
  }: CanCommandPageRemoveFixtures): Promise<void> {
    // Шаг 1: нажать кнопку 3dot.
    await page.click(page.commandPageMenu.locator('.dropdown-icon'));

    // Проверка 1.1: открыт дропдаун с опцией "Remove CAN command".
    await page.checkVisibility(page.removeCommandMenuItem, data.expected.dropdownOpened);

    // Шаг 2: выбрать "Remove CAN command".
    await page.click(page.removeCommandMenuItem);

    // Проверка 2.1: открыто окно "Confirm removal".
    await page.checkText(
      page.confirmRemovalTitle,
      data.confirmRemovalTitle,
      data.expected.confirmOpened,
    );

    // Шаг 3: нажать "Delete" в окне "Confirm removal".
    const removed = page.startCaseResponseWait(
      'DELETE',
      `${data.api.canCommands}${page.pageRemoveProfileId}/${page.removedCommandId}`,
    );
    await page.click(page.confirmRemovalDeleteButton);
    await removed();

    // Проверка 3.1: окно закрыто, открыта вкладка "CAN COMMANDS (1)" выбранного профиля.
    await page.checkElementCount(page.confirmRemovalModal, 0, data.expected.canTabOpened);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.pageRemoveProfileId}/can-commands(\\?.*)?$`),
      {},
      data.expected.canTabOpened,
    );
    await page.checkText(
      page.activeProfileTab,
      data.canTabAfterRemoval,
      data.expected.canTabOpened,
    );

    // Проверка 3.2: "AA-900402 cmd 2" осталась, "AA-900402 cmd 1" в таблице нет.
    await page.checkElementCount(
      page.findCommandRow(data.commands.kept.name),
      1,
      data.expected.tableUpdated,
    );
    await page.checkElementCount(
      page.findCommandRow(data.commands.removed.name),
      0,
      expectedResult,
    );
  }
}
