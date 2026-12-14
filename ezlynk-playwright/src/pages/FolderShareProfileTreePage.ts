import { test, type Locator, type Response } from '@playwright/test';
import { FOLDER_SHARE_PROFILE_TREE as data } from '../testdata/folderShareProfileTree.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderMoveWithContentPage } from './ProfileFolderMoveWithContentPage.js';

type FolderShareProfileTreeFixtures = Parameters<
  Parameters<typeof import('../testdata/folderShareProfileTreeFixtures.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Корень Cal ID на вкладке PUBLIC: "Share with technician" в 3dot папки и дерево шага
 * "3. SELECT PROFILES" визарда "NEW SHARE" (кейс AA-900562-001).
 */
export class FolderShareProfileTreePage extends ProfileFolderMoveWithContentPage {
  /** Email техника B из окружения; читается в Preconditions. */
  private recipientEmail = '';
  /** Id draft-копии, ещё не опубликованной в папку (для Cleanup). */
  private pendingDraftId: number | null = null;

  /**
   * Находит хост-компонент визарда "NEW SHARE" (отсоединяется от DOM при закрытии).
   * @returns Локатор компонента визарда.
   */
  get wizardHost(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard');
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get wizard(): Locator {
    return this.wizardHost.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок визарда.
   * @returns Локатор заголовка.
   */
  get wizardTitle(): Locator {
    return this.wizard.locator('app-modal-title .title').first();
  }

  /**
   * Находит активный шаг в цепочке шагов визарда.
   * @returns Локатор названия текущего шага.
   */
  get activeBreadcrumb(): Locator {
    return this.wizard.locator('.modal-state-breadcrumb-active');
  }

  /**
   * Находит отображаемый шаг визарда.
   * @returns Локатор текущего шага.
   */
  get currentStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator(`input[placeholder="${data.emailPlaceholder}"]`);
  }

  /**
   * Находит кнопку "Next" текущего шага визарда.
   * @returns Локатор кнопки "Next".
   */
  get nextButton(): Locator {
    return this.currentStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.nextText) });
  }

  /**
   * Находит окно подтверждения "CANCEL SHARING".
   * @returns Локатор окна подтверждения.
   */
  get cancelSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title .title', {
        hasText: formatExactText(data.cancelSharingTitle),
      }),
    });
  }

  /**
   * Находит строку папки в дереве шага "3. SELECT PROFILES" (без учёта вложенных строк).
   * @param name Имя папки.
   * @returns Локатор строки папки.
   */
  getTreeFolder(name: string): Locator {
    return this.currentStep.locator('li.ecu-profiles-and-folders-tree__row._folder').filter({
      has: this.page.locator(
        `:scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит строку профиля среди вложенных строк папки дерева шага 3.
   * @param folder Строка папки.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getTreeProfileIn(folder: Locator, name: string): Locator {
    return folder.locator(
      `.ecu-profiles-and-folders-tree__children li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${name}"]`,
    );
  }

  /**
   * Находит чекбокс строки дерева шага 3.
   * @param row Строка папки или профиля.
   * @returns Локатор поля чекбокса.
   */
  getTreeCheckbox(row: Locator): Locator {
    return row.locator(':scope > .ecu-profiles-and-folders-tree__checkbox-wrapper input');
  }

  /**
   * Раскрывает папку дерева шага 3, если она свёрнута.
   * @param folder Строка папки.
   */
  async expandTreeFolder(folder: Locator): Promise<void> {
    const collapser = folder.locator(
      ':scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line .ecu-profiles-and-folders-tree__collapser-icon',
    );
    await this.waitFor(collapser);
    if (/\b_collapsed\b/.test((await collapser.getAttribute('class')) ?? '')) {
      await this.click(collapser);
      await this.waitFor(
        folder.locator(
          ':scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__children',
        ),
      );
    }
  }

  /**
   * Запускает ожидание ответа API визарда по окончанию пути.
   * @param method HTTP-метод.
   * @param path Путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startWizardResponseWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname.endsWith(path),
    );
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID своя папка "AA-900562 Folder with content"
   * с профилем "AA-900562 pub 3" и вложенной папкой "AA-900562 Nested folder" с профилем
   * "AA-900562 pub 4"; стартовая страница — корень Cal ID.
   */
  async prepareFolderShareTree(): Promise<void> {
    // Email техника B читается до входа: без переменной окружения кейс падает на подготовке.
    this.recipientEmail = data.readTechnicianBEmail();
    await this.logIn();
    await this.deleteRunShareFolders();
    await this.createRootFolder(data.folderName);
    await this.scrollToFolderRow(data.folderName);
    const folderId = await this.openFolderByName(data.folderName);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.nestedFolderName);
    const { folders = [] }: FolderListBody = await this.submitFolder(folderId);
    await this.waitFor(this.modal, 'detached');
    const nested = folders.find((folder) => folder.name === data.nestedFolderName);
    if (!nested) throw new Error(`В папке ${data.folderName} нет ${data.nestedFolderName}`);

    // Общие "AAT-REAL pub 3"/"pub 4" уже расшарены технику B, поэтому профили папки — свои копии.
    this.pendingDraftId = await this.createProfileCopy(data.pub3ProfileName);
    await this.publishToFolder(this.pendingDraftId, [data.folderName], folderId);
    this.pendingDraftId = await this.createProfileCopy(data.pub4ProfileName);
    await this.publishToFolder(
      this.pendingDraftId,
      [data.folderName, data.nestedFolderName],
      nested.id,
    );
    this.pendingDraftId = null;

    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.folderName);
  }

  /**
   * Удаляет из корня Cal ID папки кейса текущего прогона (вместе с содержимым) через 3dot → "Delete".
   */
  async deleteRunShareFolders(): Promise<void> {
    const { folders = [] }: FolderListBody = await this.openCalIdRoot();
    const own = folders.filter(
      (folder) =>
        folder.parentId === null &&
        folder.name.startsWith(data.folderPrefix) &&
        isRunName(folder.name),
    );
    for (const folder of own) {
      await this.scrollToFolderRow(folder.name);
      await this.deleteFolder(folder.name);
    }
  }

  /**
   * Выполняет Cleanup: закрывает визард "NEW SHARE" без создания шары (Escape → "CANCEL SHARING" → "Yes").
   */
  async closeShareWizard(): Promise<void> {
    if (!(await this.wizardHost.count())) return;
    if (!(await this.cancelSharingModal.count())) {
      await test.step(`Нажать клавишу Escape в визарде [визард=${data.wizardTitle}]`, async () => {
        await this.page.keyboard.press('Escape');
        await Promise.race([
          this.cancelSharingModal.waitFor({ timeout: data.slowRequestTimeoutMs }),
          this.wizardHost.waitFor({ state: 'detached', timeout: data.slowRequestTimeoutMs }),
        ]);
      });
    }
    if (await this.cancelSharingModal.count())
      await this.click(
        this.cancelSharingModal
          .locator('app-modal-footer app-button')
          .filter({ hasText: formatExactText(data.confirmYesText) }),
      );
    await this.waitFor(this.wizardHost, 'detached');
  }

  /**
   * Выполняет Cleanup: удаляет свои папки (с профилями) и неопубликованную копию профиля.
   */
  async deleteRunShareData(): Promise<void> {
    await this.deleteRunShareFolders();
    if (this.pendingDraftId !== null) await this.deleteDraftProfile(this.pendingDraftId);
    this.pendingDraftId = null;
  }

  /**
   * Сценарий AA-900562-001: 3dot папки → "Share with technician" → Email техника B → "Next" → "Next";
   * на шаге "3. SELECT PROFILES" дерево папки с профилями "pub 3" и "pub 4", доступными для шаринга.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderShareProfileTree({
    folderPage: page,
    expectedResult,
  }: FolderShareProfileTreeFixtures): Promise<void> {
    const { expected } = data;
    const noAvailable = new RegExp(`^(?!.*\\b${data.noAvailableClass}\\b)`);

    // Шаг 1: кнопка 3dot в строке папки.
    await page.hover(page.getFolderRow(data.folderName));
    await page.click(page.getFolderMenuButton(data.folderName));
    await page.waitFor(page.getMenuItem(data.lastMenuOption));
    await page.checkVisibility(page.getMenuItem(data.shareOption), expected.menu);

    // Шаг 2: опция "Share with technician".
    await page.click(page.getMenuItem(data.shareOption));
    await page.checkVisibility(page.wizard, expected.wizard);
    await page.checkText(page.wizardTitle, formatExactText(data.wizardTitle), expected.wizard);
    await page.checkText(
      page.activeBreadcrumb,
      formatExactText(data.steps.technician),
      expected.wizard,
    );

    // Шаг 3: Email техника B.
    const suggested = page.startWizardResponseWait('GET', data.api.technicianEmails);
    await page.fill(page.technicianEmailInput, page.recipientEmail, { sensitive: true });
    await suggested();
    await page.checkEqual(
      (await page.technicianEmailInput.inputValue()) === page.recipientEmail,
      true,
      'поле Email содержит Email техника B',
      expected.email,
    );
    await page.checkClass(page.nextButton, /^(?!.*\bdisabled\b)/, expected.email);

    // Шаг 4: "Next" — шаг "2. CHOOSE CAL ID".
    const calIdsListed = page.startWizardResponseWait('GET', data.api.availableCalIds);
    await page.click(page.nextButton);
    await calIdsListed();
    await page.checkText(
      page.activeBreadcrumb,
      formatExactText(data.steps.calId),
      expected.calIdStep,
    );

    // Шаг 5: "Next" на шаге "2. CHOOSE CAL ID" — шаг "3. SELECT PROFILES" с деревом папок.
    const profilesListed = page.startWizardResponseWait('POST', data.api.availableProfiles);
    await page.click(page.nextButton);
    await profilesListed();
    await page.checkText(
      page.activeBreadcrumb,
      formatExactText(data.steps.profiles),
      expected.profilesTree,
    );
    const folder = page.getTreeFolder(data.folderName);
    await page.checkVisibility(folder, expected.profilesTree);
    await page.checkClass(folder, noAvailable, expected.profilesTree);
    await page.expandTreeFolder(folder);
    const nested = folder.locator(
      `li.ecu-profiles-and-folders-tree__row._folder:has(> .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line[title="${data.nestedFolderName}"])`,
    );
    await page.checkVisibility(nested, expected.profilesTree);
    await page.checkClass(nested, noAvailable, expected.profilesTree);
    await page.expandTreeFolder(nested);
    const pub3 = page.getTreeProfileIn(folder, data.pub3ProfileName);
    const pub4 = page.getTreeProfileIn(nested, data.pub4ProfileName);
    await page.checkVisibility([pub3, pub4], expected.profilesTree);
    await page.checkAttribute(
      page.getTreeCheckbox(pub3),
      'disabled',
      /.*/,
      { not: true },
      expected.profilesTree,
    );
    await page.checkAttribute(
      page.getTreeCheckbox(pub4),
      'disabled',
      /.*/,
      { not: true },
      expectedResult,
    );
  }
}
