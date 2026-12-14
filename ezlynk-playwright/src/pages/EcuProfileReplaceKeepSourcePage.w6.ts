import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_REPLACE_KEEP_SOURCE as data } from '../testdata/ecuProfileReplaceKeepSource.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { EcuProfileCopyEditorOffPage } from './EcuProfileCopyEditorOffPage.w6.js';

type ReplaceKeepSourceFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceKeepSourceFixtures.w6.js').test>[2]
>[0];

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpText(text)}\\s*$`);
}

/**
 * Визард "Replace profile" → "Create a new profile" для public-профиля в подпапке
 * "AAT-REAL Folder with content" и подготовка кейса AA-900535-001 (своя копия "AAT-REAL pub 3").
 * Подпапка и исходный профиль находятся переходом по строкам списков (базовая страница AA-900479),
 * все данные читаются с экрана и из ответов на запросы самого приложения.
 */
export class EcuProfileReplaceKeepSourcePage extends EcuProfileCopyEditorOffPage {
  /** Вход выполнен: уборке есть что проверять. */
  private keepSessionReady = false;

  /** Идентификатор копии-исходника этого прогона. */
  private keepSourceId: number | undefined;

  private keepSubfolderId: number | undefined;

  /** Нажата кнопка "Confirm" визарда замены: профиль мог быть создан даже без ответа стенда. */
  private replaceConfirmed = false;

  /** Идентификатор профиля, созданного заменой (из test-id его строки). */
  private createdId: number | undefined;

  /** Имя профиля, созданного заменой (поле "Profile name" шага "Adjust profile info"). */
  private createdName = '';

  /**
   * Возвращает идентификатор подпапки "AAT-REAL Folder with content".
   * @returns Идентификатор подпапки.
   */
  get subfolderId(): number {
    if (this.keepSubfolderId === undefined) throw new Error(`Нет папки ${data.subfolderName}`);
    return this.keepSubfolderId;
  }

  /**
   * Находит кнопку 3dot на странице профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит активную вкладку страницы профиля.
   * @returns Локатор активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит видимый шаг открытого визарда.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит все шаги открытого визарда.
   * @returns Локатор шагов визарда.
   */
  get wizardSteps(): Locator {
    return this.page.locator('app-modal-wizard-step');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит видимый шаг визарда публикации.
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит содержимое информационного окна.
   * @returns Локатор содержимого окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит заголовок информационного окна.
   * @returns Локатор заголовка окна "Profile is replaced".
   */
  get infoModalTitle(): Locator {
    return this.infoModalContent.locator('app-modal-title .title');
  }

  /**
   * Находит чекбоксы "Use existing file" блоков модулей шага "2. Upload binary files".
   * @returns Локатор чекбоксов.
   */
  get useExistingBoxes(): Locator {
    return this.wizardStep.locator('app-check-box[formcontrolname="useExisting"]');
  }

  /**
   * Находит поле чекбокса "Remove old profile after replacement" шага подтверждения.
   * @returns Локатор поля чекбокса.
   */
  get removeOldCheckbox(): Locator {
    return this.wizardStep.locator('app-check-box[test-id$="_remove_old"] input');
  }

  /**
   * Находит поле "Profile name" шага "4. Adjust profile info".
   * @returns Локатор поля ввода.
   */
  get adjustNameInput(): Locator {
    return this.wizardStep.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Confirm", "Publish").
   * @returns Локатор кнопки.
   */
  getWizardButton(text: string): Locator {
    return this.wizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит узел дерева папок визарда публикации по имени папки.
   * @param name Имя папки.
   * @returns Локатор узла дерева.
   */
  getPublishTreeItem(name: string): Locator {
    return this.publishStep
      .locator('app-tree .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит строку профиля в таблице открытой папки по точному имени.
   * @param name Имя профиля.
   * @returns Локатор строки таблицы.
   */
  getFolderProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит имя профиля в таблице открытой папки по точному совпадению.
   * @param name Имя профиля.
   * @returns Локатор имени профиля в строке таблицы.
   */
  getFolderProfileName(name: string): Locator {
    return this.getFolderProfileRow(name).locator('.profile-name-link');
  }

  /**
   * Открывает вкладку INFO профиля по id и дожидается меню профиля.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: 'public' | 'draft', id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Выбирает опцию меню 3dot страницы профиля.
   * @param option Текст опции меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Находит подпапку "AAT-REAL Folder with content" и профиль "AAT-REAL pub 3" переходом по строкам
   * PUBLIC: корень → "AAT-REAL Target folder" → подпапка; id подпапки — из URL открытой страницы.
   * @returns Идентификатор профиля "AAT-REAL pub 3" из test-id его строки.
   */
  async findCaseData(): Promise<number> {
    await this.openSourceFolder();
    const folderId = Number(/\/folder\/(\d+)/.exec(this.page.url())?.[1]);
    if (!Number.isInteger(folderId) || folderId <= 0)
      throw new Error(`Нет id папки ${data.subfolderName} в URL ${this.page.url()}`);
    this.keepSubfolderId = folderId;
    return this.knownSourceId;
  }

  /**
   * Открывает подпапку "AAT-REAL Folder with content" на вкладке PUBLIC с сортировкой по имени по убыванию,
   * дожидается её списка (запрос самого приложения) и догружает порции до строки профиля.
   * @param row Строка профиля, которую нужно показать.
   */
  async openCaseSubfolder(row: Locator): Promise<void> {
    const expectedFolder = String(this.subfolderId);
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      let total: number | undefined;
      /**
       * Запоминает число записей подпапки из ответа порции, который запросило приложение.
       * @param response Ответ страницы.
       */
      const collectTotal = (response: Response) => {
        const url = new URL(response.url());
        if (url.pathname !== data.api.publicList || !response.ok()) return;
        if (url.searchParams.get('folderId') !== expectedFolder) return;
        response.json().then(
          (body: { countTotal?: unknown }) => {
            if (typeof body.countTotal === 'number') total = body.countTotal;
          },
          () => undefined,
        );
      };
      const listed = this.page.waitForResponse(
        (response) => {
          const url = new URL(response.url());
          return (
            response.request().method() === 'GET' &&
            url.pathname === data.api.publicList &&
            url.searchParams.get('folderId') === expectedFolder
          );
        },
        { timeout: data.apiTimeoutMs },
      );
      listed.catch(() => undefined);
      this.page.on('response', collectTotal);
      try {
        await this.openRoute(
          `${data.routes.buildPublicFolder(this.subfolderId)}${data.folderSortQuery}`,
        );
        const response =
          await test.step(`Дождаться списка подпапки PUBLIC [папка=${data.subfolderName}, id=${expectedFolder}]`, () =>
            listed);
        await this.checkEqual(response.ok(), true, 'список подпапки PUBLIC получен');
        await this.scrollToListRow(row, () => total);
      } finally {
        this.page.off('response', collectTotal);
      }
      if ((await row.count()) > 0) return;
    }
  }

  /**
   * Создаёт копию "AAT-REAL pub 3" (попадает в DRAFT) из меню 3dot её строки без открытия редактора.
   * @returns Идентификатор копии.
   */
  async createTemplateCopy(): Promise<number> {
    await this.openSourceRowMenu();
    await this.selectCopyOption();
    await this.fill(this.copyModalNameInput, data.sourceName);
    await this.checkValue(this.copyModalNameInput, data.sourceName);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startApiWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-copy-ecu-profile-modal', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.copyProfile} без id копии`);
    this.keepSourceId = id;
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Публикует draft-копию в подпапку "AAT-REAL Folder with content": 3dot → "Publish" → папка → "Next" → "Publish".
   * @param id Идентификатор draft-копии.
   */
  async publishToSubfolder(id: number): Promise<void> {
    await this.openProfileInfo('draft', id);
    await this.selectProfileOption(data.options.publish);
    await this.checkText(this.wizardTitle, data.stepTitles.publishFolder);
    const subfolder = this.getPublishTreeItem(data.subfolderName);
    const collapser = this.getPublishTreeItem(data.subfolderParentName).locator(
      '.item-state .icon-dropdown-icon-collapsed',
    );
    await this.waitFor(subfolder.or(collapser).first());
    if (!(await subfolder.isVisible())) await this.click(collapser);
    await this.click(subfolder.locator('.item-name'));
    await this.checkClass(subfolder, /\bselected\b/);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.publishConfirm);
    const published = this.startApiWait('POST', `/api/ECUProfile/${id}/Publish`);
    await this.click(this.getWizardButton('Publish'));
    await this.checkEqual((await published()).ok(), true, 'публикация профиля принята стендом');
    // После Publish приложение само переходит на INFO public-профиля: ждём этот переход.
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Проходит визард замены до шага "6. Confirm replacement": "Create a new profile", "Use existing file"
   * во всех блоках модулей, шаги конфигурации, описания и release notes без изменений.
   */
  async openConfirmStep(): Promise<void> {
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.checkClass(
      this.wizardStep.locator('app-radio[test-id$="_radio_type-creating"] .dot'),
      /\bchecked\b/,
    );
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.upload);
    await this.waitFor(this.useExistingBoxes.first());
    for (const box of await this.useExistingBoxes.all()) {
      await this.click(box.locator('label'));
      await this.checkCheckbox(box.locator('input'));
    }
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.configuration);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.adjust);
    await this.checkValue(
      this.adjustNameInput,
      new RegExp(`^${formatRegExpText(data.sourceName)}_\\d{8}_\\d{4}$`),
    );
    this.createdName = await this.getInputValue(this.adjustNameInput);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.releaseNotes);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.confirm);
  }

  /**
   * Запоминает id профиля, созданного заменой, из test-id его строки в открытой подпапке.
   */
  async readCreatedId(): Promise<void> {
    const row = this.getFolderProfileRow(this.createdName);
    if ((await row.count()) !== 1) return;
    const id = Number((await row.getAttribute('test-id'))?.replace('ecu_profile_id_', ''));
    if (Number.isInteger(id) && id > 0) this.createdId = id;
  }

  /**
   * Cleanup: удаляет по id через UI (3dot → "Delete" на вкладке INFO) профиль, созданный заменой, и
   * копию-исходник этого прогона; "AAT-REAL pub 3" и чужие профили не трогает.
   */
  async deleteKeepSourceProfiles(): Promise<void> {
    if (!this.keepSessionReady || !isRunName(data.sourceName)) return;
    if (this.createdId === undefined && this.replaceConfirmed && this.createdName) {
      await this.openCaseSubfolder(this.getFolderProfileRow(this.createdName));
      await this.readCreatedId();
    }
    // Сначала профиль, созданный заменой, затем исходная копия.
    if (this.createdId !== undefined) {
      await this.deleteOwnProfileById(this.createdId);
      this.createdId = undefined;
    }
    if (this.keepSourceId !== undefined) {
      await this.deleteOwnProfileById(this.keepSourceId);
      this.keepSourceId = undefined;
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, своя копия "AAT-REAL pub 3" в подпапке
   * "AAT-REAL Folder with content", визард замены открыт на шаге "6. Confirm replacement".
   */
  async prepareKeepSourceCase(): Promise<void> {
    await this.logIn();
    this.keepSessionReady = true;
    await this.findCaseData();
    const draftId = await this.createTemplateCopy();
    await this.publishToSubfolder(draftId);
    await this.checkText(this.activeProfileTab, data.infoTab);
    await this.openConfirmStep();
  }

  /**
   * Сценарий AA-900535-001: "Confirm" при выключенном "Remove old profile after replacement" —
   * исходный и новый профиль одновременно в подпапке "AAT-REAL Folder with content".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceKeepsSource({
    replaceKeepSourcePage: page,
    expectedResult,
  }: ReplaceKeepSourceFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: "Confirm" при выключенном "Remove old profile after replacement".
    await page.checkCheckbox(page.removeOldCheckbox, { not: true });
    const replaced = page.startApiWait(
      'POST',
      `/api/ECUProfile/${page.keepSourceId}/Replacement/New`,
    );
    page.replaceConfirmed = true;
    await page.click(page.getWizardButton('Confirm'));
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.infoModalTitle, data.replacedTitle, expected.replacedModal);
    await page.checkElementCount(page.wizardSteps, 0, expected.replacedModal);

    // Шаг 2: "OK" в окне "Profile is replaced".
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.infoModalTitle, 0, expected.modalClosed);

    // Шаг 3: подпапка "AAT-REAL Folder with content" на вкладке PUBLIC.
    await page.openCaseSubfolder(page.getFolderProfileRow(page.createdName));
    await page.readCreatedId();
    await page.scrollToListRow(page.getFolderProfileRow(data.sourceName));
    await page.checkVisibility(page.getFolderProfileName(data.sourceName), expected.bothProfiles);
    await page.checkElementCount(
      page.getFolderProfileName(data.sourceName),
      1,
      expected.bothProfiles,
    );
    await page.checkVisibility(page.getFolderProfileName(page.createdName), expectedResult);
  }
}
