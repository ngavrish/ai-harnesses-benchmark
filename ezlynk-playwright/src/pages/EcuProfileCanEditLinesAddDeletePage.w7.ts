import { type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_EDIT_LINES_ADD_DELETE as data } from '../testdata/ecuProfileCanEditLinesAddDelete.w7.js';
import { EcuProfileCanCommandPageRemovePage } from './EcuProfileCanCommandPageRemovePage.w7-1.js';

type CanEditLinesAddDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanEditLinesAddDeleteFixtures.w7.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactLineText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Редактор строк CAN-команды (AA-900406-001): собственная копия "AA-900406 CAN" с командой "AA-900406 cmd",
 * окно "EDIT COMMAND LINES", добавление строки "+ Add line" и удаление её корзиной по наведению.
 * Только UI: исходный профиль ищется прокруткой своей папки, id копии берётся из ответа стенда на "Create",
 * отправленного самим приложением; уборка удаляет только копию этого прогона по её id.
 */
export class EcuProfileCanEditLinesAddDeletePage extends EcuProfileCanCommandPageRemovePage {
  /**
   * Находит ссылку "Edit lines" блока строк на странице команды.
   * @returns Локатор ссылки.
   */
  get editLinesLink(): Locator {
    return this.commandPage.locator('app-panel.command-lines-panel a.edit-lines');
  }

  /**
   * Находит окно "EDIT COMMAND LINES" (тег app-edit-command-lines-modal не имеет размеров).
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
   * Находит строки данных окна (без строки заголовков столбцов).
   * @returns Локатор строк.
   */
  get editLinesRows(): Locator {
    return this.editLinesModal.locator('app-edit-command-lines .line:not(.header-line)');
  }

  /**
   * Находит кнопку "+ Add line" окна.
   * @returns Локатор кнопки.
   */
  get addLineButton(): Locator {
    return this.editLinesModal
      .locator('app-edit-command-lines .button-container app-button-icon')
      .filter({ hasText: data.addLineText });
  }

  /**
   * Находит строку окна по названию "Line N".
   * @param name Название строки.
   * @returns Локатор строки.
   */
  findEditLine(name: string): Locator {
    return this.editLinesRows.filter({
      has: this.page.locator('.line-number-cell', { hasText: formatExactLineText(name) }),
    });
  }

  /**
   * Находит поля данных строки (Arb id, byte 1…8).
   * @param line Строка окна.
   * @returns Локатор полей ввода.
   */
  findLineValueInputs(line: Locator): Locator {
    return line.locator('.line-value-cell app-hex-input input');
  }

  /**
   * Находит кнопку с иконкой корзины строки.
   * @param line Строка окна.
   * @returns Локатор иконки удаления.
   */
  findLineDeleteIcon(line: Locator): Locator {
    return line.locator('.line-delete-cell img.delete-icon');
  }

  /**
   * Копирует исходный профиль с его вкладки INFO под именем кейса: 3dot → "Copy" → имя → снять
   * "Open in editor" → "Create" → "OK" в "PROFILE CREATED".
   * @param sourceId Id исходного профиля.
   */
  override async copySourceForPageRemove(sourceId: number): Promise<void> {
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
   * Выполняет Preconditions: вход техником A, копия "AA-900406 CAN" без CAN-команд, команда "AA-900406 cmd"
   * со строкой "Line 1", страница команды → "Edit lines"; стартовая страница — окно "EDIT COMMAND LINES".
   */
  async prepareCanEditLinesAddDeleteCase(): Promise<void> {
    await this.logIn();
    const sourceId = await this.findSourceProfileId();
    await this.copySourceForPageRemove(sourceId);
    await this.openCaseCanCommandsTab();
    // Копия должна быть без CAN-команд: перенесённые из источника команды удаляются.
    while ((await this.canCommandRows.count()) > 0) {
      await this.removeCommandRow(this.canCommandRows.first());
    }
    await this.checkText(this.activeProfileTab, data.emptyCanTab);
    const commandId = await this.createPageRemoveCommand(data.command);
    await this.checkText(this.activeProfileTab, data.canTabWithCommand);
    await this.click(
      this.findCommandRow(data.command.name).locator('.main-column .text-cell').first(),
    );
    await this.checkUrl(
      this.page,
      new RegExp(`/profile/${this.pageRemoveProfileId}/can-commands/${commandId}(\\?.*)?$`),
    );
    await this.click(this.editLinesLink);
    await this.checkText(this.editLinesModalTitle, data.editLinesTitle);
    await this.checkElementCount(this.editLinesRows, 1);
    await this.checkElementCount(this.findEditLine(data.firstLineName), 1);
  }

  /**
   * Cleanup: закрывает окно "EDIT COMMAND LINES" кнопкой "Cancel" без сохранения.
   */
  async closeEditLinesModal(): Promise<void> {
    if (!(await this.editLinesModal.count())) return;
    await this.click(
      this.editLinesModal
        .locator('app-button')
        .filter({ hasText: formatExactLineText(data.cancelButton) }),
    );
    await this.waitFor(this.editLinesModal, 'detached');
  }

  /**
   * Cleanup: удаляет команду кейса через 3dot → "Remove CAN command" → "Delete" на вкладке "CAN COMMANDS".
   */
  override async removeCaseCommands(): Promise<void> {
    if (this.pageRemoveProfileId === undefined) return;
    await this.openCaseCanCommandsTab();
    const row = this.findCommandRow(data.command.name);
    if (await row.count()) await this.removeCommandRow(row);
  }

  /**
   * Сценарий AA-900406-001: "+ Add line" добавляет "Line 2", наведение показывает корзину, корзина удаляет
   * "Line 2", а "Line 1" остаётся.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEditLinesAddDelete({
    canEditLinesAddDeletePage: page,
    expectedResult,
  }: CanEditLinesAddDeleteFixtures): Promise<void> {
    const secondLine = page.findEditLine(data.secondLineName);
    const secondLineInputs = page.findLineValueInputs(secondLine);

    // Шаг 1: нажать "+ Add line".
    await page.click(page.addLineButton);

    // Проверка 1.1: под "Line 1" появилась "Line 2" с редактируемыми полями данных.
    await page.checkElementCount(page.editLinesRows, 2, data.expected.lineAdded);
    await page.checkText(
      page.editLinesRows.nth(0).locator('.line-number-cell'),
      formatExactLineText(data.firstLineName),
      data.expected.lineAdded,
    );
    await page.checkText(
      page.editLinesRows.nth(1).locator('.line-number-cell'),
      formatExactLineText(data.secondLineName),
      data.expected.lineAdded,
    );
    await page.checkElementCount(
      secondLineInputs,
      data.lineValueFieldCount,
      data.expected.lineAdded,
    );
    for (let index = 0; index < data.lineValueFieldCount; index += 1) {
      await page.checkEditable(secondLineInputs.nth(index), {}, data.expected.lineAdded);
    }

    // Шаг 2: навести курсор на "Line 2" (сначала курсор уводится со строк — корзина скрыта).
    const secondLineDeleteIcon = page.findLineDeleteIcon(secondLine);
    await page.hover(page.editLinesModalTitle);
    await page.waitFor(secondLineDeleteIcon, 'hidden');
    await page.hover(secondLine);

    // Проверка 2.1: рядом со строкой "Line 2" появилась кнопка с иконкой корзины.
    await page.checkVisibility(secondLineDeleteIcon, data.expected.trashShown);

    // Шаг 3: нажать кнопку с иконкой корзины.
    await page.click(secondLineDeleteIcon);

    // Проверка 3.1: "Line 2" удалена, "Line 1" осталась в окне.
    await page.checkElementCount(page.editLinesRows, 1, data.expected.lineDeleted);
    await page.checkElementCount(
      page.findEditLine(data.firstLineName),
      1,
      data.expected.lineDeleted,
    );
    await page.checkElementCount(secondLine, 0, expectedResult);
  }
}
