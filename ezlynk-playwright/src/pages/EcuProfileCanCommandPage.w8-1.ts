import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND as data } from '../testdata/ecuProfileCanCommand.w5.js';
import { EcuProfileCanCommandBasePage } from './EcuProfileCanCommandBasePage.js';

type CanCommandFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandFixtures.w8-1.js').test>[2]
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
export class EcuProfileCanCommandPage extends EcuProfileCanCommandBasePage {
  private profileId: number | undefined;

  private commandCreated = false;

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
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    await this.openFolderAtRow('public', sourceRow);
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
    const row = this.getProfileRow(data.profileName);
    await this.openFolderAtRow('draft', row);
    await this.click(row.locator('.profile-name-link'));
    await this.checkUrl(this.page, new RegExp(`/profile/${this.profileId}/info`));
    await this.click(this.canCommandsTab);
    await this.confirmDisclaimerIfShown();
    await this.checkText(this.activeProfileTab, data.initialCanTab);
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
    await this.copySourceProfile();
    await this.openCaseProfileCanCommands();
    await this.fillCommandUntilLines();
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
   * Cleanup: удаляет копию "AA-900396 CAN", созданную этим прогоном, по её id через вкладку INFO.
   */
  async deleteCaseProfiles(): Promise<void> {
    if (this.profileId === undefined || this.page.isClosed()) return;
    await this.deleteOwnProfileById(this.profileId);
    this.profileId = undefined;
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
