import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND as data } from '../testdata/ecuProfileCanCommand.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w2.w6.js';

type CanCommandFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandFixtures.w2.w6.js').test>[2]
>[0];

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вкладка "CAN COMMANDS" ECU-профиля, визард создания CAN-команды и подготовка копии профиля. */
export class EcuProfileCanCommandPage extends EcuProfileBinaryDownloadPage {
  private profileId: number | undefined;

  private commandCreated = false;

  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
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
   * Находит модальное окно копирования профиля.
   * @returns Локатор поля "ECU Profile name" окна Copy.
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
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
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
    return this.activeWizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит поле ячейки строки команды на шаге "2. Add command".
   * @param column Порядковый номер колонки значения (0 — Arb id).
   * @returns Локатор поля ввода ячейки.
   */
  getLineInput(column: number): Locator {
    return this.activeWizardStep
      .locator('.line')
      .filter({
        has: this.page.locator('.line-number-cell', {
          hasText: formatExactText(data.command.lineNumber),
        }),
      })
      .locator('.line-value-cell app-hex-input input')
      .nth(column);
  }

  /**
   * Находит строку CAN-команды кейса в таблице вкладки.
   * @returns Локатор строки таблицы.
   */
  get commandRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.text-cell', { hasText: formatExactText(data.command.name) }),
    });
  }

  /**
   * Открывает папку Cal ID и дожидается ответа API со списком её профилей.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили папки из ответа API.
   */
  async openFolder(folder: 'public' | 'draft'): Promise<ProfileListBody> {
    const apiPath = folder === 'public' ? data.api.publicList : data.api.draftList;
    // Слушатель ставится до перехода: перезагрузка приложения на стенде бывает дольше тайм-аута метода.
    const listLoaded = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === apiPath && response.ok(),
      { timeout: data.listTimeoutMs },
    );
    listLoaded.catch(() => undefined);
    await this.openRoute(folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder);
    const response: Response = await test.step(`Дождаться списка профилей [путь=${apiPath}]`, () =>
      listLoaded);
    return (await response.json()) as ProfileListBody;
  }

  /**
   * Копирует профиль "AAT-REAL ECMTCM public" без открытия редактора и запоминает id копии.
   */
  async copySourceProfile(): Promise<void> {
    await this.openFolder('public');
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    await this.hover(sourceRow);
    await this.click(sourceRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const body = (await (await created).json()) as { id: number };
    this.profileId = body.id;
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии; на стенде копия попадает в DRAFT, поэтому открывает её оттуда.
   */
  async openCaseProfileCanCommands(): Promise<void> {
    await this.openFolder('draft');
    await this.click(this.getProfileRow(data.profileName).locator('.profile-name-link'));
    await this.checkUrl(this.page, new RegExp(`/profile/${this.profileId}/info`));
    await this.click(this.canCommandsTab);
    await this.confirmDisclaimerIfShown();
    await this.checkText(this.activeProfileTab, data.initialCanTab);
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
   * Открывает визард, заполняет шаг "1. Add command" и строку "Line 1" шага "2. Add command".
   */
  async fillCommandUntilLines(): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactText(data.step1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), data.command.name);
    await this.fill(
      this.activeWizardStep.locator('textarea[name="description"]'),
      data.command.description,
    );
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactText(data.step2Title));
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
  }

  /**
   * Выполняет Preconditions: вход, копия профиля без CAN-команд, визард на шаге "2. Add command".
   */
  async prepareCanCommandCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseProfiles();
    await this.copySourceProfile();
    await this.openCaseProfileCanCommands();
    await this.fillCommandUntilLines();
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
   * Удаляет созданную CAN-команду через 3dot → "Remove CAN command" → "Delete".
   */
  async removeCommandIfCreated(): Promise<void> {
    if (!this.commandCreated || this.profileId === undefined) return;
    if (!/\/can-commands/.test(this.page.url())) {
      await this.openRoute(`${data.routes.draftFolder}/profile/${this.profileId}/can-commands`);
      await this.confirmDisclaimerIfShown();
    }
    await this.hover(this.commandRow);
    await this.click(this.commandRow.locator('app-context-menu .dropdown-icon'));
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
    await this.waitFor(this.commandRow, 'detached');
    this.commandCreated = false;
  }

  /**
   * Удаляет копии "AA-900396 CAN" этого варианта из папки Cal ID: чекбокс, корзина, "Delete".
   */
  async deleteCaseProfiles(): Promise<void> {
    const { profiles = [] } = await this.openFolder('draft');
    if (!profiles.some((profile) => profile.name === data.profileName)) return;
    const rows = this.getProfileRow(data.profileName);
    for (const row of await rows.all()) await this.click(row.locator('app-check-box'));
    await this.click(this.page.locator('.delete-action'));
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    await deleted;
    await this.checkElementCount(rows, 0);
  }

  /**
   * Сценарий AA-900396-001: Next на шаге "2. Add command" и Save на шаге "3. Select repeat rate".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandSave({
    canCommandPage: page,
    expectedResult,
  }: CanCommandFixtures): Promise<void> {
    // Шаг 1: Next.
    await page.click(page.getStepButton('Next'));
    await page.checkText(
      page.activeStepTitle,
      formatExactText(data.step3Title),
      data.expected.repeatRateStep,
    );

    // Шаг 2: Save на шаге "3. Select repeat rate".
    const saved = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${data.api.canCommands}${page.profileId}` &&
        response.ok(),
    );
    await page.click(page.getStepButton('Save'));
    await saved;
    page.commandCreated = true;
    await page.checkElementCount(page.commandWizard, 0, data.expected.wizardClosed);
    await page.checkUrl(page.page, new RegExp(`/profile/${page.profileId}/can-commands`));
    await page.checkText(page.activeProfileTab, data.createdCanTab, data.expected.canTabOpened);
    await page.checkVisibility(page.commandRow);
    await page.checkText(
      page.commandRow.locator('.text-cell').nth(1),
      formatExactText(data.command.description),
      expectedResult,
    );
  }
}
