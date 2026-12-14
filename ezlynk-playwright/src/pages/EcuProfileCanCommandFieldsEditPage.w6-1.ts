import { expect, test, type Locator, type Request, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND_FIELDS_EDIT as data } from '../testdata/ecuProfileCanCommandFieldsEdit.w6-1.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w6-1.js';

type FieldsEditFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandFieldsEditFixtures.w6-1.js').test>[2]
>[0];

type CommandField = 'name' | 'description';

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Страница CAN-команды собственной копии ECU-профиля: поля "COMMAND NAME", "REPEAT RATE", "DESCRIPTION"
 * и окно "CHANGE REPEAT RATE"; подготовка копии с командой и Cleanup кейса AA-900399-001.
 */
export class EcuProfileCanCommandFieldsEditPage extends EcuProfileBinaryDownloadPage {
  private caseProfileId: number | undefined;

  private caseCommandId: number | undefined;

  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactPattern(name) }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactPattern(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactPattern(text) });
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
    return this.activeWizardStep
      .locator('app-button')
      .filter({ hasText: formatExactPattern(text) });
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
        has: this.page.locator('.line-number-cell', {
          hasText: formatExactPattern(data.command.lineNumber),
        }),
      })
      .locator('.line-value-cell app-hex-input input')
      .nth(column);
  }

  /**
   * Находит компонент поля страницы CAN-команды.
   * @param field Поле: имя или описание команды.
   * @returns Локатор app-textarea поля.
   */
  getCommandField(field: CommandField): Locator {
    return this.page.locator('app-can-command app-textarea').filter({
      has: this.page.locator(`.textarea__content[test-id$="_command_${field}"]`),
    });
  }

  /**
   * Находит кнопку с иконкой карандаша поля.
   * @param field Поле: имя или описание команды.
   * @returns Локатор кнопки редактирования.
   */
  getPencilButton(field: CommandField): Locator {
    return this.getCommandField(field).locator('.textarea__content__controls-img');
  }

  /**
   * Находит поле ввода, которое появляется после нажатия карандаша.
   * @param field Поле: имя или описание команды.
   * @returns Локатор input/textarea редактирования.
   */
  getFieldEditor(field: CommandField): Locator {
    return this.getCommandField(field).locator(
      '.textarea__content__field__field-item_text_editable',
    );
  }

  /**
   * Находит кнопку с иконкой галочки поля.
   * @param field Поле: имя или описание команды.
   * @returns Локатор кнопки сохранения.
   */
  getCheckMarkButton(field: CommandField): Locator {
    return this.getCommandField(field).locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Находит отображаемое значение поля (без режима редактирования).
   * @param field Поле: имя или описание команды.
   * @returns Локатор текста поля.
   */
  getFieldPreview(field: CommandField): Locator {
    return this.getCommandField(field).locator(
      'p.textarea__content__field__field-item_text_preview',
    );
  }

  /**
   * Находит текст описания, отличный от подсказки пустого поля.
   * @returns Локатор текста описания без класса placeholder.
   */
  get descriptionText(): Locator {
    return this.getCommandField('description').locator(
      'p.textarea__content__field__field-item_text_preview:not(.placeholder)',
    );
  }

  /**
   * Находит контрол поля "REPEAT RATE".
   * @returns Локатор значения repeat rate с шевроном.
   */
  get repeatRateControl(): Locator {
    return this.page.locator('app-can-command .repeat-rate');
  }

  /**
   * Находит заголовок окна "CHANGE REPEAT RATE".
   * @returns Локатор заголовка окна.
   */
  get repeatRateModalTitle(): Locator {
    return this.page.locator('app-change-repeat-rate-modal app-modal-title .title');
  }

  /**
   * Находит плашки значений окна "CHANGE REPEAT RATE".
   * @returns Локатор всех плашек.
   */
  get repeatRateTiles(): Locator {
    return this.page.locator('app-change-repeat-rate-modal .repeat-rate-block');
  }

  /**
   * Находит строку CAN-команды кейса (исходное или новое имя) в таблице вкладки.
   * @returns Локатор строки таблицы.
   */
  get caseCommandRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.text-cell', {
        hasText: new RegExp(`^\\s*(${data.command.name}|${data.command.renamed})\\s*$`),
      }),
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
   * Закрывает визард создания CAN-команды без сохранения, если он остался открыт.
   */
  async closeWizardIfOpen(): Promise<void> {
    if (!(await this.activeWizardStep.count())) return;
    await this.click(this.activeWizardStep.locator('app-modal-close-button'));
    await this.waitFor(this.commandWizard, 'detached');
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
  async copyCaseProfile(): Promise<void> {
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
      this.caseProfileId = ((await response.json()) as { id: number }).id;
      await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    }
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    // Ответ оборван шлюзом: копия на стенде всё равно создаётся, её id берётся из строки в DRAFT.
    if (this.caseProfileId === undefined) this.caseProfileId = await this.readCopyIdFromDraft();
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии; копия на стенде попадает в DRAFT, поэтому путь — из DRAFT.
   */
  async openCaseCanCommands(): Promise<void> {
    await this.openRoute(`${data.routes.draftFolder}/profile/${this.caseProfileId}/can-commands`);
    await this.confirmDisclaimerIfShown();
  }

  /**
   * Создаёт CAN-команду "AA-900399 cmd" визардом (Line 1: 7E0 / 01, интервал "None") и открывает её страницу.
   */
  async createCaseCommand(): Promise<void> {
    await this.checkText(this.activeProfileTab, /^\s*can commands \(0\)\s*$/i);
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), data.command.name);
    await this.fill(
      this.activeWizardStep.locator('textarea[name="description"]'),
      data.command.originalDescription,
    );
    await this.click(this.getStepButton('Next'));
    const clickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    await this.fill(
      this.getLineInput(columns.indexOf(data.command.arbIdColumn)),
      data.command.arbId,
    );
    await this.fill(
      this.getLineInput(columns.indexOf(data.command.byte1Column)),
      data.command.byte1,
    );
    await this.waitForButtonClickDelay(clickedAt);
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step3Title));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${data.api.canCommands}${this.caseProfileId}` &&
        response.ok(),
    );
    await this.click(this.getStepButton('Save'));
    const savedResponse: Response = await saved;
    this.caseCommandId = ((await savedResponse.json()) as { id: number }).id;
    await this.waitFor(this.commandWizard, 'detached');
    await this.click(
      this.caseCommandRow.locator('.main-column .text-cell', {
        hasText: formatExactPattern(data.command.name),
      }),
    );
    await this.checkUrl(
      this.page,
      new RegExp(`/profile/${this.caseProfileId}/can-commands/${this.caseCommandId}`),
    );
    await this.checkText(this.getFieldPreview('name'), formatExactPattern(data.command.name));
    await this.checkText(this.repeatRateControl, formatExactPattern(data.initialRepeatRate));
    await this.checkText(
      this.getFieldPreview('description'),
      formatExactPattern(data.command.originalDescription),
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, копия профиля, CAN-команда и её страница.
   */
  async prepareFieldsEditCase(): Promise<void> {
    await this.logIn();
    await this.copyCaseProfile();
    await this.openCaseCanCommands();
    await this.createCaseCommand();
  }

  /**
   * Нажимает галочку поля и дожидается сохранения значения на сервере.
   * @param field Поле: имя или описание команды.
   */
  async saveField(field: CommandField): Promise<void> {
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname ===
          `${data.api.canCommands}${this.caseProfileId}/${this.caseCommandId}/${field}` &&
        response.ok(),
    );
    await this.click(this.getCheckMarkButton(field));
    await saved;
  }

  /**
   * Cleanup: удаляет CAN-команду кейса через 3dot → "Remove CAN command" → "Delete".
   */
  async removeCaseCommand(): Promise<void> {
    if (this.caseProfileId === undefined || this.caseCommandId === undefined) return;
    await this.closeWizardIfOpen();
    await this.openCaseCanCommands();
    await this.hover(this.caseCommandRow);
    await this.click(this.caseCommandRow.locator('app-context-menu .dropdown-icon'));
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
    await this.waitFor(this.caseCommandRow, 'detached');
    this.caseCommandId = undefined;
  }

  /**
   * Cleanup: удаляет свою копию по id с её вкладки INFO: 3dot → "Delete" → "Delete". Копия ищется в DRAFT
   * и PUBLIC; если её нет ни там, ни там, ничего не делает. Чужие профили не трогает.
   */
  async deleteOwnProfileById(): Promise<void> {
    const id = this.caseProfileId;
    if (id === undefined) return;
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
          .filter({ hasText: formatExactPattern(data.deleteOption) }),
      );
      const deleted = this.startRequestOutcomeWait('DELETE', data.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
      const response = await deleted();
      if (response && !response.ok())
        throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      break;
    }
    this.caseProfileId = undefined;
  }

  /**
   * Сценарий AA-900399-001: переименование команды, смена repeat rate, изменение, удаление и добавление описания.
   * @param fixtures Подготовленная страница команды и текст ожидаемого результата.
   */
  static async checkCanCommandFieldsEdit({
    canCommandFieldsEditPage: page,
    expectedResult,
  }: FieldsEditFixtures): Promise<void> {
    const { command, expected } = data;

    // Шаг 1: карандаш у "COMMAND NAME".
    await page.click(page.getPencilButton('name'));
    await page.checkEditable(page.getFieldEditor('name'), {}, expected.nameEditable);

    // Шаги 2–3: новое имя и галочка.
    await page.fill(page.getFieldEditor('name'), command.renamed);
    await page.saveField('name');
    await page.checkText(
      page.getFieldPreview('name'),
      formatExactPattern(command.renamed),
      expected.nameSaved,
    );

    // Шаг 4: контрол "REPEAT RATE".
    await page.click(page.repeatRateControl);
    await page.checkText(
      page.repeatRateModalTitle,
      formatExactPattern(data.repeatRateModalTitle),
      expected.rateModalOpened,
    );
    const labels = (await page.repeatRateTiles.locator('.repeat-rate-value').allTextContents()).map(
      (text) => text.trim(),
    );
    await page.checkMinimum(labels.length, 2, 'Число плашек repeat rate', expected.rateModalOpened);
    for (const label of labels)
      await page.checkPattern(
        label,
        data.repeatRatePattern,
        'Значение плашки',
        expected.rateModalOpened,
      );
    const currentIndex = labels.indexOf(data.initialRepeatRate);
    const currentTile = page.repeatRateTiles.nth(currentIndex);
    await page.checkVisibility(
      currentTile.locator('img.checkmark-on-list'),
      expected.currentRateChecked,
    );

    // Шаг 5: плашка сразу за "None".
    const nextLabel = labels[currentIndex + 1] ?? '';
    const nextTile = page.repeatRateTiles.nth(currentIndex + 1);
    await page.click(nextTile);
    await page.checkVisibility(nextTile.locator('img.checkmark-on-list'), expected.newRateChecked);

    // Шаг 6: "Save" в окне "CHANGE REPEAT RATE".
    const rateSaved = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname.endsWith(`/${page.caseCommandId}/repeatRate`) &&
        response.ok(),
    );
    await page.click(page.getModalButton('app-change-repeat-rate-modal', 'Save'));
    await rateSaved;
    await page.checkElementCount(page.repeatRateModalTitle, 0, expected.rateSaved);
    await page.checkText(page.repeatRateControl, formatExactPattern(nextLabel), expected.rateSaved);

    // Шаг 7: карандаш у "DESCRIPTION".
    await page.click(page.getPencilButton('description'));
    await page.checkEditable(page.getFieldEditor('description'), {}, expected.descriptionEditable);

    // Шаги 8–9: замена описания и галочка.
    await page.fill(page.getFieldEditor('description'), '');
    await page.fill(page.getFieldEditor('description'), command.changedDescription);
    await page.saveField('description');
    await page.checkText(
      page.descriptionText,
      formatExactPattern(command.changedDescription),
      expected.descriptionChanged,
    );
    await page.checkElementCount(
      page.getCommandField('description').locator('p', { hasText: command.originalDescription }),
      0,
      expected.descriptionChanged,
    );

    // Шаги 10–12: удаление описания.
    await page.click(page.getPencilButton('description'));
    await page.fill(page.getFieldEditor('description'), '');
    await page.saveField('description');
    await page.checkClass(
      page.getFieldPreview('description'),
      /\bplaceholder\b/,
      expected.descriptionRemoved,
    );
    await page.checkElementCount(page.descriptionText, 0, expected.descriptionRemoved);

    // Шаг 13: карандаш у пустого "DESCRIPTION".
    await page.click(page.getPencilButton('description'));
    await page.checkEditable(
      page.getFieldEditor('description'),
      {},
      expected.descriptionEditableAgain,
    );

    // Шаги 14–15: новое описание и галочка.
    await page.fill(page.getFieldEditor('description'), command.addedDescription);
    await page.saveField('description');
    await page.checkText(
      page.descriptionText,
      formatExactPattern(command.addedDescription),
      expectedResult,
    );
  }
}
