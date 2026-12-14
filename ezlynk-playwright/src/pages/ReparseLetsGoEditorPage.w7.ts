import { expect, test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_BINARY_DOWNLOAD as tech } from '../testdata/ecuProfileBinaryDownload.w5.js';
import { REPARSE_LETS_GO_EDITOR as data } from '../testdata/reparseLetsGoEditor.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w2.w7-1.js';
import type { ReparseLetsGoEditorAdmin } from './ReparseLetsGoEditorAdmin.w7.js';

type ReparseLetsGoEditorFixtures = Parameters<
  Parameters<typeof import('../testdata/reparseLetsGoEditorFixtures.w7.js').test>[2]
>[0];

/**
 * Готовит регулярное выражение точного совпадения текста с учётом пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение для текста.
 */
function createExactTextPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Техник A кейса AA-900681-001: profile_1 из ECM-файла "AAT-REAL RAM 4MB" на конфигурации кейса, открытие
 * его в ECU Editor после замены конфигурации администратором, окно "ECU Profile was updated successfully" и
 * кнопка "Let's go!".
 */
export class ReparseLetsGoEditorPage extends EcuProfileBinaryDownloadPage {
  /** Id profile_1, созданного этим прогоном. */
  private profileId: number | undefined;

  /** Отправлен ли запрос создания profile_1 (Cleanup ищет профиль только после него). */
  private createRequested = false;

  /** ECM-файл общего профиля "AAT-REAL RAM 4MB". */
  private binary?: Buffer;

  /** Вкладка или страница, на которой открыт ECU Editor. */
  private editorPage: Page | undefined;

  /** Выполнен ли вход техника (без него Cleanup не нужен). */
  private sessionReady = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A и объектом администратора.
   * @param page Браузерная страница теста.
   * @param admin Администратор кейса в отдельном контексте.
   */
  constructor(
    page: Page,
    readonly admin: ReparseLetsGoEditorAdmin,
  ) {
    super(page);
  }

  /**
   * Находит строку profile_1 в списке DRAFT Cal ID.
   * @returns Локатор строки.
   */
  get profileRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: data.profileName }),
    });
  }

  /**
   * Находит видимый шаг мастера "Add ECU Profile".
   * @returns Локатор шага.
   */
  get wizardStep(): Locator {
    return this.page.locator(
      'app-create-ecu-profile-wizard-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит заголовок видимого шага мастера "Add ECU Profile".
   * @returns Локатор заголовка.
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит блок "ECM BINARY FILE" шага загрузки файлов.
   * @returns Локатор блока.
   */
  get ecmUploadBlock(): Locator {
    return this.wizardStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.ecmUploadBlock }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?".
   * @returns Локатор переключателя.
   */
  get oemNoRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemNo });
  }

  /**
   * Находит конфигурацию кейса в списке "ECM CONFIGURATIONS" мастера.
   * @returns Локатор пункта списка.
   */
  get caseConfigurationItem(): Locator {
    return this.wizardStep.locator('.list-item._config').filter({
      has: this.page.getByText(createExactTextPattern(this.admin.configurationName)),
    });
  }

  /**
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.wizardStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Находит чекбокс "Open in Editor" шага "6. Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.wizardStep.locator('app-check-box[test-id$="_open-in-editor"]');
  }

  /**
   * Возвращает страницу открытого ECU Editor.
   * @returns Страница ECU Editor.
   */
  get knownEditorPage(): Page {
    if (!this.editorPage) throw new Error('ECU Editor не открыт');
    return this.editorPage;
  }

  /**
   * Находит видимый заголовок окна повторного разбора профиля.
   * @returns Локатор заголовка.
   */
  get reparseHeader(): Locator {
    return this.knownEditorPage.locator(`${data.selectors.reparseHeader}:visible`);
  }

  /**
   * Находит видимый блок успешного повторного разбора.
   * @returns Локатор блока.
   */
  get reparseSuccess(): Locator {
    return this.knownEditorPage.locator(`${data.selectors.reparseSuccess}:visible`);
  }

  /**
   * Находит кнопку "Let's go!" в окне успешного повторного разбора.
   * @returns Локатор кнопки.
   */
  get letsGoButton(): Locator {
    return this.reparseSuccess.getByText(data.letsGoButton, { exact: true });
  }

  /**
   * Находит корень дерева мап "ECM MAPS" в ECU Editor.
   * @returns Локатор заголовка корня дерева.
   */
  get mapTreeRoot(): Locator {
    return this.knownEditorPage.locator(data.selectors.mapTreeRoot);
  }

  /**
   * Находит приглашение выбрать мапу на стартовой странице ECU Editor.
   * @returns Локатор текста приглашения.
   */
  get mapInvite(): Locator {
    return this.knownEditorPage.locator(data.selectors.mapInvite);
  }

  /**
   * Находит поле "ECM configuration" блока "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS".
   * @returns Локатор поля.
   */
  get profileEcmConfigValue(): Locator {
    return this.page
      .locator(data.selectors.profileConfigPanel)
      .filter({
        has: this.page.locator('app-panel-header', { hasText: data.profileConfigPanelTitle }),
      })
      .locator(data.selectors.profileConfigField)
      .filter({ hasText: data.profileEcmConfigLabel });
  }

  /**
   * Находит опцию открытого меню 3dot по названию.
   * @param title Название опции.
   * @returns Локатор опции.
   */
  getMenuOption(title: RegExp): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: title });
  }

  /**
   * Находит кнопку видимого шага мастера по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getWizardButton(text: 'Next' | 'Create'): Locator {
    return this.wizardStep.locator('app-button').filter({ hasText: createExactTextPattern(text) });
  }

  /**
   * Дожидается задержки app-button после появления элемента: более ранний клик стенд отбрасывает.
   */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: shownAt, ms: data.buttonClickDelayMs },
        { timeout: data.loadTimeoutMs },
      );
    });
  }

  /**
   * Дожидается шага мастера с указанным заголовком и задержки его кнопок.
   * @param title Заголовок шага.
   */
  async waitForWizardStep(title: RegExp): Promise<void> {
    await test.step(`Дождаться шага мастера [шаг=${title}]`, async () => {
      await this.wizardStepTitle
        .filter({ hasText: title })
        .waitFor({ timeout: data.loadTimeoutMs });
    });
    await this.waitForClickDelay();
  }

  /**
   * Нажимает "Next" и дожидается следующего шага мастера.
   * @param nextTitle Заголовок следующего шага.
   */
  async clickWizardNext(nextTitle: RegExp): Promise<void> {
    await this.click(this.getWizardButton('Next'));
    await this.waitForWizardStep(nextTitle);
  }

  /**
   * Открывает список DRAFT Cal ID R672350BCA и догружает порции прокруткой, как пользователь, пока не
   * появится строка profile_1: записи других прогонов могут вытеснить её из первой порции.
   */
  async openDraftList(): Promise<void> {
    await this.openRoute(data.draftRoute);
    const rows = this.page.locator('app-table-body-row');
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await this.profileRow.count()) > 0) return;
      const shown = await rows.count();
      await this.hover(rows.last());
      await test.step(`Прокрутить список DRAFT [строк=${shown}]`, () =>
        this.page.mouse.wheel(0, data.listWheelPx));
      const grown = await expect(rows)
        .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
        .then(
          () => true,
          () => false,
        );
      if (!grown) return;
    }
  }

  /**
   * Находит id profile_1 в списке DRAFT по атрибуту строки.
   * @returns Id профиля либо undefined, если профиля нет.
   */
  async findProfileId(): Promise<number | undefined> {
    await this.openDraftList();
    if ((await this.profileRow.count()) === 0) return undefined;
    const testId = await this.getAttribute(this.profileRow.first(), data.selectors.rowIdAttribute, {
      required: true,
    });
    const id = data.rowIdPattern.exec(testId)?.[1];
    if (!id) throw new Error(`Неожиданный ${data.selectors.rowIdAttribute} строки: ${testId}`);
    return Number(id);
  }

  /**
   * Preconditions: техник A входит и скачивает ECM-файл общего профиля "AAT-REAL RAM 4MB"
   * (подтверждение паролем аккаунта).
   */
  async saveSourceBinary(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.restoreAccountPasswordMethod();
    await this.openRoute(data.sourceProfile.filesRoute);
    await this.checkTitle(this.page, new RegExp(`^${data.sourceProfile.name} - `));
    await this.click(this.ecmDownloadLink);
    await this.fill(this.modalPasswordInput, tech.credentials.testPassword, { sensitive: true });
    const downloaded = this.page.waitForEvent('download', { timeout: data.slowApiTimeoutMs });
    downloaded.catch(() => undefined);
    await this.click(this.modalConfirmButton);
    this.binary =
      await test.step(`Прочитать скачанный файл [профиль=${data.sourceProfile.name}]`, async () => {
        const download = await downloaded;
        const chunks: Buffer[] = [];
        for await (const chunk of await download.createReadStream()) {
          chunks.push(Buffer.from(chunk as Uint8Array));
        }
        await download.delete();
        return Buffer.concat(chunks);
      });
  }

  /**
   * Preconditions: создаёт profile_1 мастером "Add ECU Profile" в строке Cal ID R672350BCA: имя, ECM-файл,
   * OEM "No", конфигурация кейса, DRAFT PROFILE без "Open in Editor" → "Create"; проверяет, что профиль
   * ссылается на конфигурацию кейса.
   */
  async createProfileFromBinary(): Promise<void> {
    if (!this.binary) throw new Error('Нет скачанного ECM-файла');
    await this.openRoute(data.publicRoute);
    const addButton = this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
    await this.waitFor(addButton);
    await this.waitForClickDelay();
    const configsLoaded = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.mapConfigs && response.ok(),
      { timeout: data.loadTimeoutMs },
    );
    configsLoaded.catch(() => undefined);
    await this.click(addButton);
    await this.waitForWizardStep(data.profileSteps.review);
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      configsLoaded);
    await this.clickWizardNext(data.profileSteps.name);
    await this.fill(this.wizardStep.locator('input[formcontrolname="name"]'), data.profileName);
    await this.clickWizardNext(data.profileSteps.upload);
    const validated = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.validateEcmFile,
      { timeout: data.slowApiTimeoutMs },
    );
    validated.catch(() => undefined);
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.loadTimeoutMs });
    chooser.catch(() => undefined);
    await this.click(this.ecmUploadBlock.locator('.file-uploader-container'));
    const file = {
      name: data.binaryFileName,
      mimeType: 'application/octet-stream',
      buffer: this.binary,
    };
    await test.step(`Выбрать файл в диалоге [файл=${file.name}]`, async () => {
      await (await chooser).setFiles(file);
    });
    await test.step(`Дождаться проверки файла [файл=${file.name}]`, async () => {
      const response = await validated;
      if (!response.ok()) throw new Error(`Проверка ECM-файла: HTTP ${response.status()}`);
    });
    await this.click(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.clickWizardNext(data.profileSteps.configuration);
    await this.click(this.caseConfigurationItem);
    await this.checkClass(this.caseConfigurationItem, /\bcheck\b/);
    await this.clickWizardNext(data.profileSteps.details);
    await this.clickWizardNext(data.profileSteps.createAs);
    await this.click(this.draftProfileRadio.locator('label'));
    await this.checkClass(this.draftProfileRadio.locator('.dot'), /\bchecked\b/);
    if ((await this.openInEditorBox.locator('.icon.checked').count()) > 0)
      await this.click(this.openInEditorBox);
    await this.checkElementCount(this.openInEditorBox.locator('.icon.checked'), 0);
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      { timeout: data.slowApiTimeoutMs },
    );
    created.catch(() => undefined);
    this.createRequested = true;
    await this.click(this.getWizardButton('Create'));
    const id = await test.step(`Дождаться создания профиля [имя=${data.profileName}]`, async () => {
      const response = await created;
      if (!response.ok()) throw new Error(`Создание профиля: HTTP ${response.status()}`);
      return ((await response.json()) as { id: number }).id;
    });
    this.profileId = id;
    await this.openRoute(data.routes.buildProfileTab('draft', id, 'files'));
    await this.checkTextContains(
      this.profileEcmConfigValue,
      this.admin.configurationName,
      'ECM-конфигурация profile_1',
    );
  }

  /**
   * Preconditions: открывает profile_1 в ECU Editor (3dot строки → "Open in Editor") впервые после замены и
   * дожидается окна "ECU Profile was updated successfully" с кнопкой "Let's go!".
   */
  async openProfileInEditor(): Promise<void> {
    await this.openDraftList();
    await this.hover(this.profileRow);
    await this.click(this.profileRow.locator('app-context-menu .dropdown-icon'));
    const popup = this.page.context().waitForEvent('page', { timeout: data.loadTimeoutMs });
    popup.catch(() => undefined);
    await this.click(this.getMenuOption(data.openInEditorOption));
    this.editorPage =
      await test.step(`Дождаться открытия ECU Editor [профиль=${data.profileName}]`, () =>
        Promise.race([
          popup,
          this.page
            .waitForURL(data.routes.editor, { timeout: data.loadTimeoutMs })
            .then(() => this.page),
        ]));
    await this.checkUrl(this.knownEditorPage, new RegExp(`/wp/ecueditor/${this.profileId}`));
    await test.step(`Дождаться окончания повторного разбора [профиль=${data.profileName}]`, async () => {
      await this.knownEditorPage
        .locator(
          `${data.selectors.reparseSuccess}:visible, ${data.selectors.reparseFailed}:visible`,
        )
        .first()
        .waitFor({ timeout: data.reparseTimeoutMs });
    });
    await this.checkText(this.reparseHeader, data.updatedText);
    await this.checkVisibility(this.letsGoButton);
  }

  /**
   * Cleanup: закрывает ECU Editor и удаляет profile_1.
   */
  async cleanUp(): Promise<void> {
    if (!this.sessionReady) return;
    const editor = this.editorPage;
    if (editor && editor !== this.page) {
      await test.step(`Закрыть вкладку ECU Editor [адрес=${editor.url()}]`, () => editor.close());
    }
    this.editorPage = undefined;
    if (!this.createRequested) return;
    const id = this.profileId ?? (await this.findProfileId());
    if (id !== undefined) await this.deleteOwnProfileById(id);
    this.profileId = undefined;
    this.createRequested = false;
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * DRAFT и PUBLIC; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['draft', 'public'] as const) {
      await this.openRoute(data.routes.buildProfileTab(folder, id, 'info'));
      const isFound =
        await test.step(`Дождаться вкладки INFO профиля [id=${id}, папка=${folder}]`, () =>
          Promise.race([
            menuButton.waitFor({ timeout: data.loadTimeoutMs }).then(() => true),
            this.page
              .waitForURL(/\/wp\/notFound/, { timeout: data.loadTimeoutMs })
              .then(() => false),
          ]).catch(() => false));
      if (!isFound) continue;
      await this.waitForClickDelay();
      await this.click(menuButton);
      await this.click(this.getMenuOption(data.deleteOption));
      const deleted = this.page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === data.api.deleteItems,
        { timeout: data.loadTimeoutMs },
      );
      deleted.catch(() => undefined);
      await this.click(
        this.page.locator('app-delete-ecu-item-modal app-button').filter({
          hasText: data.deleteButton,
        }),
      );
      await test.step(`Дождаться удаления профиля [id=${id}]`, async () => {
        const response = await deleted;
        if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      });
      return;
    }
  }

  /**
   * Сценарий AA-900681-001: в ECU Editor с profile_1 после повторного разбора нажать "Let's go!" —
   * открывается стартовая страница ECU Editor.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLetsGoStartPage({
    reparseLetsGoEditorPage: page,
    expectedResult,
  }: ReparseLetsGoEditorFixtures): Promise<void> {
    // Шаг 1: нажать кнопку "Let's go!".
    await page.click(page.letsGoButton);
    // 1.1: окно обновления закрыто, открыт ECU Editor profile_1 со стартовой страницей.
    await page.checkElementCount(page.reparseHeader, 0, data.expected.modalClosed);
    await page.checkUrl(
      page.knownEditorPage,
      new RegExp(`/wp/ecueditor/${page.profileId}`),
      {},
      data.expected.editorUrl,
    );
    await page.checkText(page.mapTreeRoot, data.mapTreeRootText, data.expected.mapTree);
    await page.checkText(page.mapInvite, data.mapInviteText, expectedResult);
  }
}
