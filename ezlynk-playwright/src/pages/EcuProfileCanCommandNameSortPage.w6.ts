import { expect, test, type Locator, type Request, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND_NAME_SORT as data } from '../testdata/ecuProfileCanCommandNameSort.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w6-1.js';

type CommandNameSortFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandNameSortFixtures.w6.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Сортировка CAN-команд по столбцу "Command Name" (AA-900380-001): подготовка копии "AA-900380 CAN" с тремя
 * командами через UI, клики по заголовку и Cleanup только своих команд и своей копии по id.
 */
export class EcuProfileCanCommandNameSortPage extends EcuProfileBinaryDownloadPage {
  private sortProfileId: number | undefined;

  private readonly sortCommandsCreated: string[] = [];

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
          hasText: formatExactPattern(data.lineNumber),
        }),
      })
      .locator('.line-value-cell app-hex-input input')
      .nth(column);
  }

  /**
   * Находит заголовок столбца "Command Name" таблицы CAN-команд.
   * @returns Локатор заголовка.
   */
  get commandNameHeader(): Locator {
    return this.page
      .locator('app-table-header-cell')
      .filter({ hasText: formatExactPattern(data.commandNameHeader, 'i') })
      .locator('.cell.cursor-pointer');
  }

  /**
   * Находит ячейки имён CAN-команд в строках таблицы.
   * @returns Локатор ячеек имён.
   */
  get commandNameCells(): Locator {
    return this.page.locator('app-table-body-row .main-column .text-cell');
  }

  /**
   * Находит строку CAN-команды по имени.
   * @param name Имя команды.
   * @returns Локатор строки таблицы.
   */
  findCommandRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.main-column .text-cell', { hasText: formatExactPattern(name) }),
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
   * Находит id своей копии по строке в DRAFT (если ответ на копирование оборвал шлюз).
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
   * Копирует "AAT-REAL ECMTCM public" из PUBLIC папки Cal ID под именем с меткой прогона без открытия редактора.
   */
  async copySortProfile(): Promise<void> {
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
      this.sortProfileId = ((await response.json()) as { id: number }).id;
      await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    }
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    // Ответ оборван шлюзом: копия на стенде всё равно создаётся, её id берётся из строки в DRAFT.
    if (this.sortProfileId === undefined) this.sortProfileId = await this.readCopyIdFromDraft();
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии; копия на стенде попадает в DRAFT, поэтому путь — из DRAFT.
   */
  async openSortCanCommands(): Promise<void> {
    await this.openRoute(`${data.routes.draftFolder}/profile/${this.sortProfileId}/can-commands`);
    await this.confirmDisclaimerIfShown();
  }

  /**
   * Создаёт CAN-команду визардом: пустой DESCRIPTION, Line 1: 7E0 / 01, интервал "None", "Save".
   * @param name Имя команды с меткой прогона.
   */
  async createSortCommand(name: string): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), name);
    await this.fill(
      this.activeWizardStep.locator('textarea[name="description"]'),
      data.commandDescription,
    );
    await this.click(this.getStepButton('Next'));
    const clickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    await this.fill(this.getLineInput(columns.indexOf(data.arbIdColumn)), data.line.arbId);
    await this.fill(this.getLineInput(columns.indexOf(data.byte1Column)), data.line.byte1);
    await this.waitForButtonClickDelay(clickedAt);
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step3Title));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${data.api.canCommands}${this.sortProfileId}` &&
        response.ok(),
    );
    await this.click(this.getStepButton('Save'));
    await saved;
    this.sortCommandsCreated.push(name);
    await this.waitFor(this.commandWizard, 'detached');
    await this.waitFor(this.findCommandRow(name));
  }

  /**
   * Выполняет Preconditions: вход техником A, копия профиля без CAN-команд и три CAN-команды кейса.
   */
  async prepareCommandNameSortCase(): Promise<void> {
    await this.logIn();
    await this.copySortProfile();
    await this.openSortCanCommands();
    await this.checkText(this.activeProfileTab, /^\s*can commands \(0\)\s*$/i);
    for (const name of data.commandNames) await this.createSortCommand(name);
    await this.checkText(this.activeProfileTab, /^\s*can commands \(3\)\s*$/i);
    await this.checkElementCount(this.commandNameCells, data.commandNames.length);
  }

  /**
   * Дожидается, пока имена в таблице выстроятся в заданном порядке; по истечении срока порядок проверяет assert.
   * @param names Ожидаемые имена в порядке строк.
   */
  async waitForCommandOrder(names: string[]): Promise<void> {
    await test.step(`Дождаться порядка строк [первая=${names[0]}]`, async () => {
      await expect(this.commandNameCells)
        .toHaveText(
          names.map((name) => formatExactPattern(name)),
          { timeout: data.orderTimeoutMs },
        )
        .catch(() => undefined);
    });
  }

  /**
   * Читает имена CAN-команд в порядке строк таблицы.
   * @returns Имена команд.
   */
  async readCommandNames(): Promise<string[]> {
    return test.step(`Прочитать имена CAN-команд [столбец=${data.commandNameHeader}]`, async () =>
      (await this.commandNameCells.allTextContents()).map((text) => text.trim()));
  }

  /**
   * Cleanup: удаляет созданные этим прогоном CAN-команды через 3dot → "Remove CAN command" → "Delete".
   */
  async removeSortCommands(): Promise<void> {
    if (this.sortProfileId === undefined || !this.sortCommandsCreated.length) return;
    await this.openSortCanCommands();
    for (const name of [...this.sortCommandsCreated]) {
      if (!isRunName(name)) throw new Error('Имя CAN-команды без метки прогона');
      const row = this.findCommandRow(name);
      await this.hover(row);
      await this.click(row.locator('app-context-menu .dropdown-icon'));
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
      await this.waitFor(row, 'detached');
      this.sortCommandsCreated.splice(this.sortCommandsCreated.indexOf(name), 1);
    }
  }

  /**
   * Cleanup: удаляет свою копию по id с её вкладки INFO: 3dot → "Delete" → "Delete". Копия ищется в DRAFT
   * и PUBLIC; если её нет ни там, ни там, ничего не делает. Чужие профили не трогает.
   */
  async deleteSortProfile(): Promise<void> {
    const id = this.sortProfileId;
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
    this.sortProfileId = undefined;
  }

  /**
   * Сценарий AA-900380-001: первое нажатие "Command Name" — прямой алфавитный порядок, повторное — обратный.
   * @param fixtures Подготовленная вкладка "CAN COMMANDS (3)" и текст ожидаемого результата.
   */
  static async checkCommandNameSort({
    canCommandNameSortPage: page,
    expectedResult,
  }: CommandNameSortFixtures): Promise<void> {
    const ascending = data.commandNames;
    const descending = [...ascending].reverse();

    // Шаг 1: нажать заголовок столбца "Command Name".
    await page.click(page.commandNameHeader);
    await page.waitForCommandOrder(ascending);
    await page.checkDeepEqual(
      await page.readCommandNames(),
      ascending,
      'порядок CAN-команд после первого нажатия',
      data.expected.ascending,
    );

    // Шаг 2: повторно нажать заголовок столбца "Command Name".
    await page.click(page.commandNameHeader);
    await page.waitForCommandOrder(descending);
    await page.checkDeepEqual(
      await page.readCommandNames(),
      descending,
      'порядок CAN-команд после повторного нажатия',
      expectedResult,
    );
  }
}
