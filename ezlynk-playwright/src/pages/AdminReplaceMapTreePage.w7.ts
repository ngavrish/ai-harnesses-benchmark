import { test, type Locator, type Page } from '@playwright/test';
import {
  ADMIN_REPLACE_MAP_TREE as data,
  type CaseProfileKind,
} from '../testdata/adminReplaceMapTree.w7.js';
import { ECU_PROFILE_BINARY_DOWNLOAD as tech } from '../testdata/ecuProfileBinaryDownload.w5.js';
import { expect } from '../ui/failureEvidence.js';
import type { AdminReplaceMapTreeAdmin } from './AdminReplaceMapTreeAdmin.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w2.w7-1.js';

type AdminReplaceMapTreeFixtures = Parameters<
  Parameters<typeof import('../testdata/adminReplaceMapTreeFixtures.w7.js').test>[2]
>[0];

/** Состояние профиля кейса: id и признак отправленного запроса создания. */
type CaseProfile = { id?: number; requested: boolean };

/**
 * Готовит регулярное выражение точного совпадения текста с учётом пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение для текста.
 */
function createExactTextPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Техник A кейса AA-900682-001: public- и draft-профиль из ECM-файла "AAT-REAL RAM 4MB" на конфигурации
 * кейса; после замены конфигурации администратором — открытие профилей в ECU Editor, дерево мап новой
 * конфигурации и режим просмотра/редактирования мапы.
 */
export class AdminReplaceMapTreePage extends EcuProfileBinaryDownloadPage {
  /** Профили кейса, созданные этим прогоном. */
  private readonly profiles: Record<CaseProfileKind, CaseProfile> = {
    public: { requested: false },
    draft: { requested: false },
  };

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
    readonly admin: AdminReplaceMapTreeAdmin,
  ) {
    super(page);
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
   * Находит чекбокс "Open in Editor" шага "6. Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.wizardStep.locator('app-check-box[test-id$="_open-in-editor"]');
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
   * Находит кнопку "Let's go!" в окне успешного повторного разбора.
   * @returns Локатор кнопки.
   */
  get letsGoButton(): Locator {
    return this.knownEditorPage
      .locator(`${data.selectors.reparseSuccess}:visible`)
      .getByText(data.letsGoButton, { exact: true });
  }

  /**
   * Находит корень дерева мап "ECM MAPS".
   * @returns Локатор корня дерева.
   */
  get mapRoot(): Locator {
    return this.knownEditorPage.locator('.root-catalog').filter({
      has: this.knownEditorPage.locator('.nav-menu-header', { hasText: data.mapTreeRootText }),
    });
  }

  /**
   * Находит имя открытой мапы в её заголовке.
   * @returns Локатор имени мапы.
   */
  get openedMapName(): Locator {
    return this.knownEditorPage.locator(data.selectors.openedMapName);
  }

  /**
   * Находит ячейки данных открытой мапы (без заголовков осей X/Y).
   * @returns Локатор ячеек данных.
   */
  get dataCells(): Locator {
    return this.knownEditorPage.locator(data.selectors.dataCells);
  }

  /**
   * Находит ячейки данных открытой мапы, отмеченные только для чтения.
   * @returns Локатор ячеек только для чтения.
   */
  get readOnlyDataCells(): Locator {
    return this.dataCells.and(this.knownEditorPage.locator(data.selectors.readOnlyCell));
  }

  /**
   * Находит первую ячейку данных открытой мапы.
   * @returns Локатор ячейки.
   */
  get firstDataCell(): Locator {
    return this.knownEditorPage.locator(data.selectors.firstDataCell);
  }

  /**
   * Находит поле ввода значения выделенных ячеек (есть только в режиме редактирования).
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.knownEditorPage.locator(data.selectors.adjustInput);
  }

  /**
   * Находит имя мапы в дереве "ECM MAPS" по точному тексту.
   * @param name Имя мапы.
   * @returns Локатор имени узла дерева.
   */
  getTreeName(name: string): Locator {
    return this.knownEditorPage
      .locator(data.selectors.treeName)
      .filter({ hasText: createExactTextPattern(name) });
  }

  /**
   * Находит строку профиля кейса в списке PUBLIC или DRAFT Cal ID.
   * @param kind Вид профиля.
   * @returns Локатор строки.
   */
  getProfileRow(kind: CaseProfileKind): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: data.profileNames[kind] }),
    });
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
   * Открывает список PUBLIC или DRAFT Cal ID R672350BCA (свои профили, сортировка по имени) и догружает
   * порции прокруткой, как пользователь, пока не появится строка профиля кейса: записи других прогонов
   * могут вытеснить её из первой порции.
   * @param kind Вид профиля.
   */
  async openProfileList(kind: CaseProfileKind): Promise<void> {
    await this.openRoute(kind === 'public' ? data.publicListRoute : data.draftRoute);
    const rows = this.page.locator('app-table-body-row');
    const row = this.getProfileRow(kind);
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      await this.hover(rows.last());
      await test.step(`Прокрутить список ${kind.toUpperCase()} [строк=${shown}]`, () =>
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
   * Находит id профиля кейса в списке по атрибуту строки.
   * @param kind Вид профиля.
   * @returns Id профиля либо undefined, если профиля нет.
   */
  async findProfileId(kind: CaseProfileKind): Promise<number | undefined> {
    await this.openProfileList(kind);
    const row = this.getProfileRow(kind);
    if ((await row.count()) === 0) return undefined;
    const testId = await this.getAttribute(row.first(), data.selectors.rowIdAttribute, {
      required: true,
    });
    const id = data.rowIdPattern.exec(testId)?.[1];
    if (!id) throw new Error(`Неожиданный ${data.selectors.rowIdAttribute} строки: ${testId}`);
    return Number(id);
  }

  /**
   * Выполняет вход техником A. Если стенд не довёл вход до портала (долгая загрузка или зависание на
   * транзитной странице), сбрасывает cookies и входит заново с формы входа.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
      return;
    } catch (error) {
      if (new URL(this.page.url()).pathname.startsWith('/wp/')) throw error;
    }
    await test.step(`Очистить cookies сессии [путь=${new URL(this.page.url()).pathname}]`, () =>
      this.page.context().clearCookies());
    await super.logIn();
  }

  /**
   * Регистрирует закрытие всплывающих уведомлений ("ECU Profile shared" и т. п.): их присылают действия
   * других тестов на общей учётке техника A, и уведомление перекрывает 3dot первой строки списка.
   */
  async registerNotificationClosing(): Promise<void> {
    const popup = this.page.locator(data.selectors.notificationPopup);
    await test.step(`Включить закрытие всплывающих уведомлений [локатор=${popup}]`, () =>
      this.page.addLocatorHandler(popup, async (shown) => {
        await this.click(shown.locator(data.selectors.notificationClose));
      }));
  }

  /**
   * Preconditions: техник A входит и скачивает ECM-файл общего профиля "AAT-REAL RAM 4MB"
   * (подтверждение паролем аккаунта).
   */
  async saveSourceBinary(): Promise<void> {
    await this.registerNotificationClosing();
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
   * Preconditions: создаёт профиль кейса мастером "Add ECU Profile" в строке Cal ID R672350BCA: имя,
   * ECM-файл, OEM "No", конфигурация кейса, PUBLIC или DRAFT PROFILE без "Open in Editor" → "Create";
   * проверяет, что профиль ссылается на конфигурацию кейса. Если стенд отклонил запрос создания (под
   * нагрузкой шлюз изредка отвечает 405), ищет профиль в списке и, если его нет, проходит мастер заново.
   * @param kind Вид профиля.
   */
  async createProfile(kind: CaseProfileKind): Promise<void> {
    const name = data.profileNames[kind];
    let id: number | undefined;
    for (let attempt = 1; attempt <= data.createAttempts && id === undefined; attempt += 1) {
      id = await this.submitProfileWizard(kind);
      if (id === undefined) id = await this.findProfileId(kind);
    }
    if (id === undefined) throw new Error(`Профиль ${name} не создан`);
    this.profiles[kind].id = id;
    await this.openRoute(data.routes.buildProfileTab(kind, id, 'files'));
    await this.checkTextContains(
      this.profileEcmConfigValue,
      this.admin.configurationName,
      `ECM-конфигурация профиля ${name}`,
    );
  }

  /**
   * Проходит мастер "Add ECU Profile" для профиля кейса и нажимает "Create".
   * @param kind Вид профиля.
   * @returns Id созданного профиля либо undefined, если стенд отклонил запрос создания.
   */
  async submitProfileWizard(kind: CaseProfileKind): Promise<number | undefined> {
    if (!this.binary) throw new Error('Нет скачанного ECM-файла');
    const name = data.profileNames[kind];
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
    await this.fill(this.wizardStep.locator('input[formcontrolname="name"]'), name);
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
    const radio = this.wizardStep.locator(
      kind === 'public' ? data.selectors.publicRadio : data.selectors.draftRadio,
    );
    await this.click(radio.locator('label'));
    await this.checkClass(radio.locator('.dot'), /\bchecked\b/);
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
    this.profiles[kind].requested = true;
    await this.click(this.getWizardButton('Create'));
    return test.step(`Дождаться создания профиля [имя=${name}]`, async () => {
      const response = await created;
      if (!response.ok()) return undefined;
      return ((await response.json()) as { id: number }).id;
    });
  }

  /**
   * Открывает профиль кейса в ECU Editor (3dot строки → "Open in Editor"), дожидается окончания
   * "Applying latest updates" — окна "ECU Profile was updated successfully" — и нажимает "Let's go!".
   * @param kind Вид профиля.
   */
  async openProfileInEditor(kind: CaseProfileKind): Promise<void> {
    const name = data.profileNames[kind];
    const id = this.profiles[kind].id;
    await this.openProfileList(kind);
    const row = this.getProfileRow(kind);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    const popup = this.page.context().waitForEvent('page', { timeout: data.loadTimeoutMs });
    popup.catch(() => undefined);
    await this.click(this.getMenuOption(data.openInEditorOption));
    this.editorPage = await test.step(`Дождаться открытия ECU Editor [профиль=${name}]`, () =>
      Promise.race([
        popup,
        this.page
          .waitForURL(data.routes.editor, { timeout: data.loadTimeoutMs })
          .then(() => this.page),
      ]));
    await this.checkUrl(this.knownEditorPage, new RegExp(`/wp/ecueditor/${id}`));
    await test.step(`Дождаться окончания повторного разбора [профиль=${name}]`, async () => {
      await this.knownEditorPage
        .locator(
          `${data.selectors.reparseSuccess}:visible, ${data.selectors.reparseFailed}:visible`,
        )
        .first()
        .waitFor({ timeout: data.reparseTimeoutMs });
    });
    await this.checkText(this.reparseHeader, data.updatedText);
    await this.click(this.letsGoButton);
    await this.checkElementCount(this.reparseHeader, 0);
    await this.checkText(
      this.knownEditorPage.locator(data.selectors.mapTreeRoot),
      data.mapTreeRootText,
    );
  }

  /**
   * Раскрывает узел дерева мап, если его группа скрыта: клик в занятом загрузкой редакторе
   * обрабатывается с задержкой, повторный клик по раскрытому узлу свернул бы его.
   * @param groups Группа дочерних узлов.
   * @param title Заголовок узла.
   * @param name Имя узла для отчёта.
   */
  async expandTreeNode(groups: Locator, title: Locator, name: string): Promise<void> {
    await test.step(`Открыть узел дерева мап [узел=${name}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible())) await title.click({ timeout: data.treeClickTimeoutMs });
        await groups.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Раскрывает в дереве "ECM MAPS" все узлы-предки мапы и выбирает её.
   * @param name Имя мапы.
   */
  async selectTreeMap(name: string): Promise<void> {
    const root = this.mapRoot;
    await this.expandTreeNode(
      root.locator('[id$="_groups"]').first(),
      root.locator('.nav-menu-header-container'),
      data.mapTreeRootText.source,
    );
    const leaf = this.getTreeName(name).first();
    const ancestors = this.knownEditorPage
      .locator(data.selectors.treeNode)
      .filter({
        has: this.knownEditorPage
          .locator(data.selectors.nodeName)
          .filter({ hasText: createExactTextPattern(name) }),
      })
      .filter({ has: this.knownEditorPage.locator('[id$="_groups"]') });
    const count = await ancestors.count();
    await this.checkEqual(count > 0, true, `Узлы-предки мапы "${name}" в дереве`);
    for (let index = 0; index < count; index += 1) {
      const node = ancestors.nth(index);
      const nodeName =
        (await node.locator(':scope > .menu-item-name .name-fullname').first().textContent()) ?? '';
      await this.expandTreeNode(
        node.locator('[id$="_groups"]').first(),
        node.locator(':scope > .menu-item-name'),
        nodeName.trim(),
      );
    }
    const header = this.openedMapName.filter({ hasText: createExactTextPattern(name) });
    await test.step(`Выбрать мапу в дереве [мапа=${name}]`, () =>
      expect(async () => {
        if (!(await header.isVisible())) await leaf.click({ timeout: data.treeClickTimeoutMs });
        await header.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Закрывает ECU Editor без сохранения изменений: закрывает вкладку редактора (изменения не вносились).
   */
  async closeEditor(): Promise<void> {
    const editor = this.editorPage;
    this.editorPage = undefined;
    if (!editor || editor === this.page || editor.isClosed()) return;
    await test.step(`Закрыть вкладку ECU Editor [адрес=${editor.url()}]`, () => editor.close());
  }

  /**
   * Cleanup: закрывает ECU Editor и удаляет профили кейса, созданные этим прогоном, по id.
   */
  async cleanUp(): Promise<void> {
    if (!this.sessionReady) return;
    await this.closeEditor();
    for (const kind of ['public', 'draft'] as const) {
      if (!this.profiles[kind].requested) continue;
      const id = this.profiles[kind].id ?? (await this.findProfileId(kind));
      if (id !== undefined) await this.deleteOwnProfileById(id, kind);
      this.profiles[kind] = { requested: false };
    }
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется сначала
   * на вкладке своего вида, затем на другой; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   * @param kind Вид профиля (вкладка, на которой его искать сначала).
   */
  async deleteOwnProfileById(id: number, kind: CaseProfileKind): Promise<void> {
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    const folders: CaseProfileKind[] =
      kind === 'public' ? ['public', 'draft'] : ['draft', 'public'];
    for (const folder of folders) {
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
   * Проверяет дерево мап открытого профиля: мапа новой конфигурации есть, имени из прежней нет, мапа
   * открывается для просмотра.
   * @param expected Название проверки (пункт Expected results).
   */
  async checkTreeMatchesNewConfiguration(expected: string): Promise<void> {
    await this.selectTreeMap(data.newMapName);
    await this.checkText(this.openedMapName, createExactTextPattern(data.newMapName), expected);
    await this.checkElementCount(this.getTreeName(data.oldMapName), 0, expected);
    await test.step(`Дождаться ячеек мапы [мапа=${data.newMapName}]`, () =>
      this.firstDataCell.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await this.checkEqual((await this.dataCells.count()) > 0, true, expected);
  }

  /**
   * Сценарий AA-900682-001: в ECU Editor public- и draft-профиля после замены конфигурации администратором
   * дерево мап соответствует новой конфигурации; мапы public-профиля только для просмотра (1.1),
   * draft-профиля — для просмотра и редактирования (2.1).
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkMapTree({
    adminReplaceMapTreePage: page,
    expectedResult,
  }: AdminReplaceMapTreeFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть public-профиль в ECU Editor и просмотреть дерево мап.
    await page.openProfileInEditor('public');
    // 1.1: мапы по новой конфигурации, доступны для просмотра (только чтение).
    await page.checkTreeMatchesNewConfiguration(expected.publicTree);
    const publicCells = await page.dataCells.count();
    await page.checkElementCount(page.readOnlyDataCells, publicCells, expected.publicView);
    await page.click(page.firstDataCell);
    await page.checkElementCount(page.adjustInput, 0, expected.publicView);
    await page.closeEditor();

    // Шаг 2: открыть draft-профиль в ECU Editor и просмотреть дерево мап.
    await page.openProfileInEditor('draft');
    // 2.1: мапы по новой конфигурации, доступны для просмотра и редактирования.
    await page.checkTreeMatchesNewConfiguration(expected.draftTree);
    await page.checkElementCount(page.readOnlyDataCells, 0, expected.draftEdit);
    await page.click(page.firstDataCell);
    await page.checkEditable(page.adjustInput, {}, expectedResult);
  }
}
