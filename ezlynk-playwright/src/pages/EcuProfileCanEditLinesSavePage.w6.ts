import { expect, test, type Locator, type Request, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_EDIT_LINES_SAVE as data } from '../testdata/ecuProfileCanEditLinesSave.w6.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w6-1.js';

type EditLinesSaveFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanEditLinesSaveFixtures.w6.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactRegExp(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Редактор строк CAN-команды (AA-900404-001): подготовка копии "AA-900404 CAN" с командой "AA-900404 cmd",
 * окно "EDIT COMMAND LINES", блок "COMMAND LINES" страницы команды и Cleanup окна, команды и копии.
 */
export class EcuProfileCanEditLinesSavePage extends EcuProfileBinaryDownloadPage {
  private editLinesProfileId: number | undefined;

  private editLinesCommandId: number | undefined;

  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactRegExp(name) }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactRegExp(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactRegExp(text) });
  }

  /**
   * Находит поле "ECU Profile name" окна копирования.
   * @returns Локатор поля.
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
   * Находит содержимое информационного окна ("PROFILE CREATED").
   * @returns Локатор содержимого окна.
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
   * Находит кнопку "Accept" окна "Disclaimer" вкладки CAN-команд.
   * @returns Локатор кнопки Accept.
   */
  get disclaimerAcceptButton(): Locator {
    return this.getModalButton('app-disclaimer-modal', 'Accept');
  }

  /**
   * Находит кнопку "+ Add command".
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
   * Находит видимый шаг визарда.
   * @returns Локатор активного шага.
   */
  get activeWizardStep(): Locator {
    return this.commandWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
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
    return this.activeWizardStep.locator('app-button').filter({ hasText: formatExactRegExp(text) });
  }

  /**
   * Находит поле ячейки строки "Line 1" на шаге "2. Add command".
   * @param column Порядковый номер колонки значения (0 — Arb id).
   * @returns Локатор поля ввода ячейки.
   */
  getLineInput(column: number): Locator {
    return this.activeWizardStep
      .locator('.line')
      .filter({
        has: this.page.locator('.line-number-cell', { hasText: formatExactRegExp(data.lineName) }),
      })
      .locator('.line-value-cell app-hex-input input')
      .nth(column);
  }

  /**
   * Находит блок "COMMAND LINES" страницы команды.
   * @returns Локатор панели строк команды.
   */
  get commandLinesPanel(): Locator {
    return this.page.locator('app-can-command app-panel.command-lines-panel');
  }

  /**
   * Находит строки списка блока "COMMAND LINES".
   * @returns Локатор строк.
   */
  get commandLineItems(): Locator {
    return this.commandLinesPanel.locator('app-list-item');
  }

  /**
   * Находит код строки (Arb id и byte 1–8) в блоке "COMMAND LINES".
   * @param index Порядковый номер строки с нуля.
   * @returns Локатор кода строки.
   */
  findSavedLineCode(index: number): Locator {
    return this.commandLineItems.nth(index).locator('app-pair-content.code');
  }

  /**
   * Находит значение "Comment:" строки в блоке "COMMAND LINES".
   * @param index Порядковый номер строки с нуля.
   * @returns Локатор текста комментария.
   */
  findSavedLineComment(index: number): Locator {
    return this.commandLineItems
      .nth(index)
      .locator('.command-lines-panel__comment app-pair-content');
  }

  /**
   * Находит ссылку "Edit lines" блока "COMMAND LINES".
   * @returns Локатор ссылки.
   */
  get editLinesLink(): Locator {
    return this.commandLinesPanel.locator('a.edit-lines');
  }

  /**
   * Находит окно "EDIT COMMAND LINES" (сам тег app-edit-command-lines-modal не имеет размеров).
   * @returns Локатор окна.
   */
  get editLinesModal(): Locator {
    return this.page.locator('app-edit-command-lines-modal app-modal-responsive');
  }

  /**
   * Находит заголовок окна "EDIT COMMAND LINES".
   * @returns Локатор заголовка.
   */
  get editLinesModalTitle(): Locator {
    return this.editLinesModal.locator('app-modal-title .title');
  }

  /**
   * Находит строку окна "EDIT COMMAND LINES" по названию ("Line 1").
   * @param name Название строки.
   * @returns Локатор строки редактора.
   */
  findEditorLine(name: string): Locator {
    return this.editLinesModal.locator('app-edit-command-lines .line:not(.header-line)').filter({
      has: this.page.locator('.line-number-cell', { hasText: formatExactRegExp(name) }),
    });
  }

  /**
   * Находит поле значения строки окна по заголовку столбца ("Arb id", "byte 8").
   * @param name Название строки.
   * @param column Заголовок столбца.
   * @returns Локатор поля ввода.
   */
  async findEditorInput(name: string, column: string): Promise<Locator> {
    const headers = await test.step(`Прочитать заголовки столбцов [столбец=${column}]`, async () =>
      (
        await this.editLinesModal
          .locator('app-edit-command-lines .header-line .line-value-cell')
          .allTextContents()
      ).map((text) => text.trim()));
    await this.checkContains(headers, column, `столбец "${column}" есть в заголовке редактора`);
    return this.findEditorLine(name)
      .locator('.line-value-cell app-hex-input input')
      .nth(headers.indexOf(column));
  }

  /**
   * Находит ячейку "Comment" строки окна.
   * @param name Название строки.
   * @returns Локатор ячейки комментария.
   */
  findEditorCommentCell(name: string): Locator {
    return this.findEditorLine(name).locator('.line-comment-cell');
  }

  /**
   * Находит строку команды кейса в таблице вкладки "CAN COMMANDS".
   * @returns Локатор строки таблицы.
   */
  get editLinesCommandRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.text-cell', { hasText: formatExactRegExp(data.commandName) }),
    });
  }

  /**
   * Догружает порции ленивого списка папки прокруткой колёсиком над последней строкой, как пользователь,
   * пока в DOM не появится нужная строка или пока список не перестанет расти.
   * @param row Локатор строки списка или элемента внутри неё.
   * @param readTotal Число записей папки из ответа порции, который запросило само приложение.
   */
  async scrollToListRow(
    row: Locator,
    readTotal: () => number | undefined = () => undefined,
  ): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    await rows
      .first()
      .waitFor({ timeout: data.listPortionTimeoutMs })
      .catch(() => undefined);
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      const total = readTotal();
      if (shown === 0 || (total !== undefined && shown >= total)) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await rows.last().scrollIntoViewIfNeeded();
          await rows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если строка не догрузилась (оборванная порция), открывает папку заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: 'public' | 'draft', row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    const link = row.locator('.profile-name-link');
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      let total: number | undefined;
      /**
       * Запоминает число записей папки из ответа порции, который запросило приложение.
       * @param response Ответ страницы.
       */
      const collectTotal = (response: Response) => {
        if (!data.api.listPattern.test(new URL(response.url()).pathname) || !response.ok()) return;
        response.json().then(
          (body: { countTotal?: unknown }) => {
            if (typeof body.countTotal === 'number') total = body.countTotal;
          },
          () => undefined,
        );
      };
      this.page.on('response', collectTotal);
      try {
        await this.openRoute(`${route}${data.folderSortQuery}`);
        await this.scrollToListRow(link, () => total);
      } finally {
        this.page.off('response', collectTotal);
      }
      if ((await link.count()) > 0) return;
    }
  }

  /**
   * Сразу подключает ожидание исхода запроса, который отправит приложение: ответа стенда или обрыва
   * соединения шлюзом (операция на стенде при этом доходит до конца).
   * @param method HTTP-метод запроса.
   * @param path Путь запроса.
   * @returns Функция ожидания: ответ стенда или undefined, если соединение оборвалось без ответа.
   */
  startRequestOutcomeWait(method: string, path: string): () => Promise<Response | undefined> {
    /**
     * Проверяет, что запрос — ожидаемый запрос по методу и пути.
     * @param request Запрос страницы.
     * @returns true для ожидаемого запроса.
     */
    const isExpectedRequest = (request: Request) =>
      request.method() === method && new URL(request.url()).pathname === path;
    const answered = this.page.waitForResponse(
      (response) => isExpectedRequest(response.request()),
      { timeout: data.appLoadTimeoutMs },
    );
    const dropped = this.page
      .waitForEvent('requestfailed', {
        predicate: isExpectedRequest,
        timeout: data.appLoadTimeoutMs,
      })
      .then(() => undefined);
    answered.catch(() => undefined);
    dropped.catch(() => undefined);
    const outcome = Promise.race([answered, dropped]);
    outcome.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа или обрыва запроса [метод=${method}, путь=${path}]`, () =>
        outcome);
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
   * Находит id своей копии по её строке в DRAFT (если ответ на копирование оборвал шлюз).
   * @returns Идентификатор копии.
   */
  async readCopyIdFromDraft(): Promise<number> {
    const row = this.getProfileRow(data.profileName);
    await this.openFolderAtRow('draft', row);
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const match = data.profileRowIdPattern.exec(testId);
    if (!match) throw new Error(`Строка копии без id профиля: test-id=${testId}`);
    return Number(match[1]);
  }

  /**
   * Дожидается, пока пройдёт задержка app-button после предыдущего клика.
   * @param clickedAt Время предыдущего клика по performance.now() страницы.
   */
  async waitForButtonClickDelay(clickedAt: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ since, ms }) => performance.now() - since >= ms, {
        since: clickedAt,
        ms: data.buttonClickDelayMs,
      });
    });
  }

  /**
   * Копирует "AAT-REAL ECMTCM public" из PUBLIC папки Cal ID под именем с меткой прогона без открытия редактора.
   */
  async copyEditLinesProfile(): Promise<void> {
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    await this.openFolderAtRow('public', sourceRow);
    await this.hover(sourceRow);
    await this.click(sourceRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startRequestOutcomeWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    if (response?.ok()) {
      this.editLinesProfileId = ((await response.json()) as { id: number }).id;
      await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    }
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    // Ответ оборван шлюзом: копия на стенде всё равно создаётся, её id берётся из строки в DRAFT.
    if (this.editLinesProfileId === undefined)
      this.editLinesProfileId = await this.readCopyIdFromDraft();
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии; копия на стенде попадает в DRAFT, поэтому путь — из DRAFT.
   */
  async openEditLinesCanCommands(): Promise<void> {
    await this.openRoute(
      `${data.routes.draftFolder}/profile/${this.editLinesProfileId}/can-commands`,
    );
    await this.confirmDisclaimerIfShown();
  }

  /**
   * Создаёт CAN-команду "AA-900404 cmd" визардом (пустой DESCRIPTION, Line 1: 7E0 / 01, интервал "None")
   * и открывает её страницу.
   */
  async createEditLinesCommand(): Promise<void> {
    await this.checkText(this.activeProfileTab, /^\s*can commands \(0\)\s*$/i);
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactRegExp(data.step1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), data.commandName);
    await this.checkValue(this.activeWizardStep.locator('textarea[name="description"]'), '');
    await this.click(this.getStepButton('Next'));
    const clickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(this.activeStepTitle, formatExactRegExp(data.step2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    await this.fill(this.getLineInput(columns.indexOf(data.arbIdColumn)), data.original.arbId);
    await this.fill(this.getLineInput(columns.indexOf(data.byte1Column)), data.original.byte1);
    await this.waitForButtonClickDelay(clickedAt);
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactRegExp(data.step3Title));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${data.api.canCommands}${this.editLinesProfileId}` &&
        response.ok(),
    );
    await this.click(this.getStepButton('Save'));
    this.editLinesCommandId = ((await (await saved).json()) as { id: number }).id;
    await this.waitFor(this.commandWizard, 'detached');
    await this.click(
      this.editLinesCommandRow.locator('.main-column .text-cell', {
        hasText: formatExactRegExp(data.commandName),
      }),
    );
    await this.checkUrl(
      this.page,
      new RegExp(`/profile/${this.editLinesProfileId}/can-commands/${this.editLinesCommandId}`),
    );
  }

  /**
   * Нажимает "Edit lines" и проверяет исходное состояние строки "Line 1" в окне "EDIT COMMAND LINES".
   */
  async openEditLinesModal(): Promise<void> {
    await this.checkElementCount(this.commandLineItems, 1);
    await this.click(this.editLinesLink);
    await this.checkVisibility(this.editLinesModal);
    await this.checkText(this.editLinesModalTitle, formatExactRegExp(data.modalTitle));
    await this.checkElementCount(
      this.editLinesModal.locator('app-edit-command-lines .line:not(.header-line)'),
      1,
    );
    await this.checkValue(
      await this.findEditorInput(data.lineName, data.arbIdColumn),
      data.original.arbId,
    );
    await this.checkValue(
      await this.findEditorInput(data.lineName, data.byte1Column),
      data.original.byte1,
    );
    await this.checkValue(
      await this.findEditorInput(data.lineName, data.byte8Column),
      data.original.byte8,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, копия профиля, CAN-команда, её страница и окно "EDIT COMMAND LINES".
   */
  async prepareEditLinesSaveCase(): Promise<void> {
    await this.logIn();
    await this.copyEditLinesProfile();
    await this.openEditLinesCanCommands();
    await this.createEditLinesCommand();
    await this.openEditLinesModal();
  }

  /**
   * Cleanup: закрывает окно "EDIT COMMAND LINES" кнопкой "Cancel" без сохранения, если оно открыто.
   */
  async closeEditLinesModalIfOpen(): Promise<void> {
    if (!(await this.editLinesModal.count())) return;
    await this.click(this.getModalButton('app-edit-command-lines-modal', 'Cancel'));
    await this.waitFor(this.editLinesModal, 'detached');
  }

  /**
   * Cleanup: удаляет CAN-команду кейса через 3dot → "Remove CAN command" → "Delete".
   */
  async removeEditLinesCommand(): Promise<void> {
    if (this.editLinesProfileId === undefined || this.editLinesCommandId === undefined) return;
    await this.closeEditLinesModalIfOpen();
    await this.openEditLinesCanCommands();
    await this.hover(this.editLinesCommandRow);
    await this.click(this.editLinesCommandRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.removeCommandOption));
    const removed = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(data.api.canCommands) &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-delete-modal', 'Delete'));
    await removed;
    await this.waitFor(this.editLinesCommandRow, 'detached');
    this.editLinesCommandId = undefined;
  }

  /**
   * Cleanup: удаляет свою копию по id с её вкладки INFO: 3dot → "Delete" → "Delete". Копия ищется в DRAFT
   * и PUBLIC; если её нет ни там, ни там, ничего не делает. Чужие профили не трогает.
   */
  async deleteOwnProfileById(): Promise<void> {
    const id = this.editLinesProfileId;
    if (id === undefined) return;
    await this.closeEditLinesModalIfOpen();
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['draft', 'public'] as const) {
      await this.openRoute(data.routes.buildProfileInfo(folder, id));
      const isFound = await test.step(`Дождаться вкладки INFO своего профиля [id=${id}]`, () =>
        Promise.race([
          menuButton.waitFor({ timeout: data.appLoadTimeoutMs }).then(() => true),
          this.page
            .waitForURL(/\/wp\/notFound/, { timeout: data.appLoadTimeoutMs })
            .then(() => false),
        ]).catch(() => false));
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(
        this.page
          .locator('app-ecu-profile-context-menu app-context-menu-item')
          .filter({ hasText: formatExactRegExp(data.deleteOption) }),
      );
      const deleted = this.startRequestOutcomeWait('DELETE', data.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
      const response = await deleted();
      if (response && !response.ok())
        throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      break;
    }
    this.editLinesProfileId = undefined;
  }

  /**
   * Сценарий AA-900404-001: новые "Arb id", "byte 8" и "Comment" строки "Line 1" сохраняются кнопкой "Save"
   * и отображаются в блоке "COMMAND LINES".
   * @param fixtures Подготовленное окно "EDIT COMMAND LINES" и текст ожидаемого результата.
   */
  static async checkCanEditLinesSave({
    canEditLinesSavePage: page,
    expectedResult,
  }: EditLinesSaveFixtures): Promise<void> {
    const { edited, expected } = data;

    // Шаг 1: "7E1" в "Arb id" строки "Line 1".
    const arbIdInput = await page.findEditorInput(data.lineName, data.arbIdColumn);
    await page.fill(arbIdInput, edited.arbId);
    await page.checkValue(arbIdInput, edited.arbId, expected.arbIdShown);

    // Шаг 2: "FF" в "byte 8" строки "Line 1".
    const byte8Input = await page.findEditorInput(data.lineName, data.byte8Column);
    await page.fill(byte8Input, edited.byte8);
    await page.checkValue(byte8Input, edited.byte8, expected.byte8Shown);

    // Шаг 3: "AA-900404 edited" в "Comment" строки "Line 1".
    const commentCell = page.findEditorCommentCell(data.lineName);
    await page.click(commentCell.locator('.textarea__content'));
    await page.fill(commentCell.locator('textarea'), edited.comment);
    await page.checkValue(commentCell.locator('textarea'), edited.comment, expected.commentShown);

    // Шаг 4: "Save" окна "EDIT COMMAND LINES".
    const saved = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname ===
          `${data.api.canCommands}${page.editLinesProfileId}/${page.editLinesCommandId}/lines` &&
        response.ok(),
    );
    await page.click(page.getModalButton('app-edit-command-lines-modal', 'Save'));
    await saved;
    await page.checkElementCount(page.editLinesModal, 0, expected.linesSaved);
    await page.checkElementCount(page.commandLineItems, 1, expected.linesSaved);
    const middleBytes = Array.from({ length: 6 }, () => data.emptyByte);
    const savedCode = [edited.arbId, data.original.byte1, ...middleBytes, edited.byte8];
    await page.checkText(
      page.findSavedLineCode(0),
      formatExactRegExp(savedCode.join(' ')),
      expected.linesSaved,
    );
    await page.checkText(
      page.findSavedLineComment(0),
      formatExactRegExp(edited.comment),
      expectedResult,
    );
  }
}
