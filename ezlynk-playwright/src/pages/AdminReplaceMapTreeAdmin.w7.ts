import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { BASELINE_PROFILE_CREATION as admin } from '../testdata/baselineProfileCreation.w5-1.js';
import { ADMIN_REPLACE_MAP_TREE as data } from '../testdata/adminReplaceMapTree.w7.js';
import { BaselineProfileCreationPage } from './BaselineProfileCreationPage.w7.js';

/**
 * Готовит регулярное выражение точного совпадения текста с учётом пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение для текста.
 */
function createExactTextPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Проверяет, что ответ пришёл на запрос с указанным методом и путём API.
 * @param response Ответ стенда.
 * @param method HTTP-метод запроса.
 * @param path Путь API или шаблон пути.
 * @returns true для ответа на этот запрос.
 */
function checkResponseTarget(response: Response, method: string, path: string | RegExp): boolean {
  const pathname = new URL(response.url()).pathname;
  if (response.request().method() !== method) return false;
  return typeof path === 'string' ? pathname === path : path.test(pathname);
}

/**
 * Администратор кейса AA-900682-001 (отдельный контекст браузера): своя default ECM-конфигурация с меткой
 * прогона, к которой перепривязывается Cal ID R672350BCA, её замена файлом с переименованной мапой
 * "Main quantity EOM0" и уборка — возврат Cal ID исходной конфигурации и удаление своей.
 */
export class AdminReplaceMapTreeAdmin extends BaselineProfileCreationPage {
  /** Имя своей конфигурации кейса с меткой прогона. */
  readonly configurationName = data.configurationName;

  /** Id общей конфигурации, к которой изначально привязан Cal ID. */
  private sourceConfigurationId: number | undefined;

  /** Id своей конфигурации, созданной этим прогоном (из адреса её страницы). */
  private ownConfigurationId: number | undefined;

  /** Отправлен ли запрос создания своей конфигурации (Cleanup ищет её только после него). */
  private ownCreateRequested = false;

  /** Исходный CSV общей конфигурации. */
  private originalFile?: Buffer;

  /** CSV замены: исходный файл с переименованной мапой. */
  private replaceFile?: Buffer;

  /** Был ли Cal ID перепривязан к своей конфигурации (Cleanup возвращает привязку). */
  private calIdRelinked = false;

  /** Выполнен ли вход администратора (без него Cleanup конфигураций не нужен). */
  private sessionReady = false;

  /**
   * Выполняет вход администратора. Если стенд не загрузил форму или портал вовремя (долгая загрузка после
   * перезапуска стенда), сбрасывает cookies и входит заново.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch (error) {
      if (new URL(this.page.url()).pathname.startsWith('/wp/')) throw error;
      await test.step(`Очистить cookies сессии [путь=${new URL(this.page.url()).pathname}]`, () =>
        this.page.context().clearCookies());
      await super.logIn();
    }
    this.sessionReady = true;
  }

  /**
   * Связывает объект кейса с браузерной страницей администратора.
   * @param page Страница администратора в отдельном контексте.
   * @param browser Браузер теста (нужен базовому классу).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит кнопку меню 3dot заголовка конфигурации.
   * @returns Локатор кнопки меню.
   */
  get configurationMenuButton(): Locator {
    return this.page.locator('app-baseline-configuration-context-menu .dropdown-icon');
  }

  /**
   * Находит кнопку меню раздела "LINKED CAL IDS".
   * @returns Локатор кнопки меню.
   */
  get linkedCalIdsMenuButton(): Locator {
    return this.page.locator('app-baseline-link-calid-context-menu .dropdown-icon');
  }

  /**
   * Находит опцию "Link Cal IDs" меню раздела "LINKED CAL IDS".
   * @returns Локатор опции.
   */
  get linkCalIdsOption(): Locator {
    return this.page
      .locator(
        'app-baseline-link-calid-context-menu .dropdown-container app-context-menu-item .title',
      )
      .filter({ hasText: data.linkOption });
  }

  /**
   * Находит кнопку "Delete" окна удаления конфигурации.
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.page.locator('app-delete-modal app-button').filter({ hasText: data.deleteButton });
  }

  /**
   * Находит строку Cal ID кейса в шаге "Link Cal IDs" открытого визарда.
   * @returns Локатор строки списка.
   */
  get caseCalIdItem(): Locator {
    return this.wizardStep.locator('app-link-cal-ids li').filter({
      has: this.page.locator('.calid-name-column', { hasText: createExactTextPattern(data.calId) }),
    });
  }

  /**
   * Находит вариант "Yes" поля подтверждения релинка в строке Cal ID кейса.
   * @returns Локатор радиокнопки.
   */
  get relinkYesRadio(): Locator {
    return this.caseCalIdItem
      .locator('.calid-relink-column__controls app-radio')
      .filter({ hasText: data.relinkYes });
  }

  /**
   * Находит опцию меню 3dot заголовка конфигурации по названию.
   * @param title Название опции.
   * @returns Локатор опции.
   */
  getConfigurationOption(title: RegExp): Locator {
    return this.page
      .locator('app-baseline-configuration-context-menu app-context-menu-item .title')
      .filter({ hasText: title });
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getWizardFooterButton(text: 'Next' | 'Confirm'): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: createExactTextPattern(text) });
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
   * Дожидается кнопки и её задержки перед кликом.
   * @param button Кнопка.
   */
  async waitForButtonDelay(button: Locator): Promise<void> {
    await this.waitFor(button);
    await this.waitForClickDelay();
  }

  /**
   * Дожидается шага визарда с указанным заголовком и задержки его кнопок.
   * @param title Заголовок шага.
   */
  async waitForWizardStep(title: RegExp): Promise<void> {
    await test.step(`Дождаться шага визарда [шаг=${title}]`, async () => {
      await this.wizardStepTitle
        .filter({ hasText: title })
        .waitFor({ timeout: data.slowApiTimeoutMs });
    });
    await this.checkText(this.wizardStepTitle, title);
    await this.waitForClickDelay();
  }

  /**
   * Нажимает "Next" и дожидается следующего шага визарда.
   * @param nextTitle Заголовок следующего шага.
   */
  async clickWizardNext(nextTitle: RegExp): Promise<void> {
    await this.click(this.getWizardFooterButton('Next'));
    await this.waitForWizardStep(nextTitle);
  }

  /**
   * Нажимает "Confirm" последнего шага визарда и дожидается успешного ответа стенда.
   * @param method HTTP-метод запроса визарда.
   * @param path Путь API запроса.
   * @param name Описание операции для шага отчёта.
   */
  async confirmWizard(method: string, path: string | RegExp, name: string): Promise<void> {
    const done = this.page.waitForResponse(
      (response) => checkResponseTarget(response, method, path),
      { timeout: data.slowApiTimeoutMs },
    );
    done.catch(() => undefined);
    await this.click(this.getWizardFooterButton('Confirm'));
    await test.step(`Дождаться ответа визарда [операция=${name}]`, async () => {
      const response = await done;
      if (!response.ok()) throw new Error(`${name}: HTTP ${response.status()}`);
    });
  }

  /**
   * Находит строку списка CONFIGURATIONS по точному имени конфигурации.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getConfigurationRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator(data.selectors.configurationName, {
        hasText: createExactTextPattern(name),
      }),
    });
  }

  /**
   * Открывает вкладку CONFIGURATIONS и догружает список прокруткой, как пользователь, пока не появится
   * строка конфигурации.
   * @param name Имя конфигурации.
   * @returns true, если строка есть в списке.
   */
  async scrollToConfigurationRow(name: string): Promise<boolean> {
    await this.openConfigurationsTab();
    const names = this.page.locator(`app-table-body-row ${data.selectors.configurationName}`);
    await this.waitFor(names.first());
    const row = this.getConfigurationRow(name);
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await names.count();
      await this.hover(names.last());
      await test.step(`Прокрутить список конфигураций [строк=${shown}]`, () =>
        this.page.mouse.wheel(0, data.listWheelPx));
      const grown = await expect(names)
        .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
        .then(
          () => true,
          () => false,
        );
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Читает Cal ID, привязанные к конфигурации, из её строки в списке CONFIGURATIONS.
   * @param name Имя конфигурации.
   * @returns Список Cal ID строки.
   */
  async readLinkedCalIds(name: string): Promise<string[]> {
    if (!(await this.scrollToConfigurationRow(name))) throw new Error(`Нет конфигурации "${name}"`);
    const cell = this.getConfigurationRow(name).first().locator(data.selectors.configurationCalIds);
    const text = await test.step(`Прочитать Cal ID строки [конфигурация=${name}]`, async () =>
      (await cell.count()) > 0 ? cell.innerText() : '');
    return text.split(/[\s,]+/).filter(Boolean);
  }

  /**
   * Открывает страницу конфигурации кликом по её строке в списке CONFIGURATIONS.
   * @param name Имя конфигурации.
   * @returns Id конфигурации из адреса страницы либо undefined, если строки нет.
   */
  async openConfigurationByName(name: string): Promise<number | undefined> {
    if (!(await this.scrollToConfigurationRow(name))) return undefined;
    await this.click(
      this.getConfigurationRow(name).first().locator(data.selectors.configurationName),
    );
    await test.step(`Дождаться страницы конфигурации [конфигурация=${name}]`, () =>
      this.page.waitForURL(data.routes.configurationItem, { timeout: data.loadTimeoutMs }));
    const id = data.routes.configurationItem.exec(this.page.url())?.[1];
    if (!id) throw new Error(`Неожиданный адрес страницы конфигурации: ${this.page.url()}`);
    await this.waitForButtonDelay(this.configurationMenuButton);
    return Number(id);
  }

  /**
   * Открывает страницу конфигурации по id.
   * @param id Идентификатор конфигурации.
   */
  async openConfiguration(id: number): Promise<void> {
    const route = data.sourceConfiguration.buildRoute(id);
    await test.step(`Открыть страницу конфигурации [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, admin.credentials.baseUrl).href, {
        timeout: data.loadTimeoutMs,
        waitUntil: 'commit',
      });
    });
    await this.waitForButtonDelay(this.configurationMenuButton);
  }

  /**
   * Открывает вкладку CONFIGURATIONS и дожидается загрузки списка.
   */
  async openConfigurationsTab(): Promise<void> {
    await test.step(`Открыть вкладку CONFIGURATIONS [путь=${data.routes.configurations}]`, async () => {
      const listLoaded = this.page.waitForResponse(
        (response) => new URL(response.url()).pathname === data.api.list && response.ok(),
        { timeout: data.loadTimeoutMs },
      );
      await this.page.goto(new URL(data.routes.configurations, admin.credentials.baseUrl).href, {
        timeout: data.loadTimeoutMs,
        waitUntil: 'commit',
      });
      await listLoaded;
    });
  }

  /**
   * Скачивает CSV общей конфигурации Cal ID R672350BCA и готовит файл замены, в котором мапа
   * "Main quantity EOM0" переименована в "Main quantity EOM0 replace".
   */
  async saveSourceFiles(): Promise<void> {
    const sourceId = await this.openConfigurationByName(data.sourceConfiguration.name);
    if (sourceId === undefined)
      throw new Error(`Нет конфигурации "${data.sourceConfiguration.name}"`);
    this.sourceConfigurationId = sourceId;
    const button = this.page
      .locator('app-button-icon')
      .filter({ hasText: data.downloadButtonText });
    await this.waitForButtonDelay(button);
    const downloaded = this.page.waitForEvent('download', { timeout: data.loadTimeoutMs });
    downloaded.catch(() => undefined);
    await this.click(button);
    const original =
      await test.step(`Прочитать скачанный файл [конфигурация=${data.sourceConfiguration.name}]`, async () => {
        const download = await downloaded;
        const chunks: Buffer[] = [];
        for await (const chunk of await download.createReadStream()) {
          chunks.push(Buffer.from(chunk as Uint8Array));
        }
        return Buffer.concat(chunks);
      });
    const text = original.toString('latin1');
    await this.checkPattern(
      text,
      data.mapLine,
      `Строка мапы "${data.oldMapName}" файла конфигурации`,
    );
    this.originalFile = original;
    this.replaceFile = Buffer.from(
      text.replace(data.mapLine, (_line, prefix: string) => `${prefix}${data.newMapName},`),
      'latin1',
    );
  }

  /**
   * Выбирает Cal ID кейса через "Relink" → "Yes" в шаге "Link Cal IDs" открытого визарда.
   */
  async selectRelinkedCalId(): Promise<void> {
    await this.hover(this.caseCalIdItem);
    await this.click(this.caseCalIdItem.locator('.relink'));
    await this.click(this.relinkYesRadio);
    await this.checkClass(this.caseCalIdItem, /\bselected\b/);
  }

  /**
   * Выбирает CSV в поле файла открытого шага и дожидается его проверки стендом.
   * @param name Имя файла.
   * @param buffer Содержимое файла.
   */
  async selectConfigurationFile(name: string, buffer: Buffer): Promise<void> {
    const validated = this.page.waitForResponse(
      (response) => checkResponseTarget(response, 'GET', data.api.validateEcm) && response.ok(),
      { timeout: data.loadTimeoutMs },
    );
    validated.catch(() => undefined);
    await test.step(`Выбрать файл конфигурации [файл=${name}]`, () =>
      this.wizardStep
        .locator('input[type="file"]')
        .setInputFiles({ name, mimeType: 'text/csv', buffer }));
    await test.step(`Дождаться проверки файла [файл=${name}]`, () => validated);
  }

  /**
   * Создаёт свою default ECM-конфигурацию мастером "Add new configuration" и перепривязывает к ней Cal ID.
   */
  async createOwnConfiguration(): Promise<void> {
    if (!this.originalFile) throw new Error('Нет скачанного файла конфигурации');
    await this.openConfigurationsTab();
    const addButton = this.page.locator('app-button-icon').filter({ hasText: data.addButtonText });
    await this.waitForButtonDelay(addButton);
    await this.click(addButton);
    await this.waitForWizardStep(data.creationSteps.name);
    await this.fill(this.nameInput, this.configurationName);
    await this.clickWizardNext(data.creationSteps.upload);
    await this.selectConfigurationFile(data.originalFileName, this.originalFile);
    await this.click(
      this.wizardStep.locator('app-radio').filter({ hasText: data.ecmFileRadio }).locator('.dot'),
    );
    await this.clickWizardNext(data.creationSteps.link);
    await this.selectRelinkedCalId();
    await this.clickWizardNext(data.creationSteps.privateNotes);
    await this.clickWizardNext(data.creationSteps.releaseNotes);
    await this.clickWizardNext(data.creationSteps.baselines);
    await this.clickWizardNext(data.creationSteps.confirm);
    this.calIdRelinked = true;
    this.ownCreateRequested = true;
    await this.confirmWizard('POST', data.api.create, `Создание ${this.configurationName}`);
    await this.checkDeepEqual(
      await this.readLinkedCalIds(this.configurationName),
      [data.calId],
      'Cal ID своей конфигурации',
    );
    this.ownConfigurationId = await this.openConfigurationByName(this.configurationName);
  }

  /**
   * Заменяет файл своей конфигурации: 3dot → "Replace configuration" → "1. REPLACE CONFIGURATION" (файл
   * замены) → Next в окнах 1–4 → "Confirm" в окне "5. CONFIRM UPDATE".
   */
  async replaceOwnConfiguration(): Promise<void> {
    if (!this.replaceFile) throw new Error('Нет файла замены конфигурации');
    if (this.ownConfigurationId === undefined)
      throw new Error(`Нет своей конфигурации "${this.configurationName}"`);
    await this.openConfiguration(this.ownConfigurationId);
    await this.click(this.configurationMenuButton);
    await this.click(this.getConfigurationOption(data.replaceOption));
    await this.waitForWizardStep(data.replaceSteps.replace);
    await this.selectConfigurationFile(data.replaceFileName, this.replaceFile);
    await this.clickWizardNext(data.replaceSteps.adjust);
    await this.clickWizardNext(data.replaceSteps.releaseNotes);
    await this.clickWizardNext(data.replaceSteps.baselines);
    await this.clickWizardNext(data.replaceSteps.confirm);
    // Замена выпускает новую версию конфигурации с другим id: Cleanup найдёт её по имени.
    this.ownConfigurationId = undefined;
    await this.confirmWizard('PUT', data.api.replace, `Замена ${this.configurationName}`);
    await this.checkElementCount(this.wizardStep, 0);
  }

  /**
   * Cleanup: если Cal ID привязан не к исходной конфигурации, возвращает его через "Link Cal IDs" →
   * "Relink" → "Yes" → Next → Next → "Confirm" на странице исходной конфигурации.
   */
  async restoreCalIdLink(): Promise<void> {
    if (!this.calIdRelinked || this.sourceConfigurationId === undefined) return;
    const sourceId = this.sourceConfigurationId;
    const sourceName = data.sourceConfiguration.name;
    if (!(await this.readLinkedCalIds(sourceName)).includes(data.calId)) {
      await this.openConfiguration(sourceId);
      await this.waitForButtonDelay(this.linkedCalIdsMenuButton);
      await this.click(this.linkedCalIdsMenuButton);
      await this.click(this.linkCalIdsOption);
      await this.waitForWizardStep(data.linkSteps.link);
      await this.selectRelinkedCalId();
      await this.clickWizardNext(data.linkSteps.baselines);
      await this.clickWizardNext(data.linkSteps.confirm);
      await this.confirmWizard('PUT', data.api.editLinks, `Возврат ${data.calId}`);
      await this.checkContains(
        await this.readLinkedCalIds(sourceName),
        data.calId,
        'Cal ID исходной конфигурации',
      );
    }
    this.calIdRelinked = false;
  }

  /**
   * Cleanup: удаляет свою конфигурацию этого прогона по id со страницы конфигурации (3dot →
   * "Delete configuration" → "Delete"). После замены id новый, поэтому конфигурация ищется по имени
   * с меткой этого прогона. Чужие конфигурации и остатки других прогонов не трогает.
   */
  async deleteOwnConfiguration(): Promise<void> {
    if (!this.sessionReady || !this.ownCreateRequested) return;
    const id =
      this.ownConfigurationId ?? (await this.openConfigurationByName(this.configurationName));
    if (id === undefined) return;
    await this.openConfiguration(id);
    await this.click(this.configurationMenuButton);
    await this.click(this.getConfigurationOption(data.deleteConfigurationOption));
    await this.waitForButtonDelay(this.deleteConfirmButton);
    const deleted = this.page.waitForResponse(
      (response) => checkResponseTarget(response, 'DELETE', data.api.deleteConfiguration),
      { timeout: data.loadTimeoutMs },
    );
    await this.click(this.deleteConfirmButton);
    await test.step(`Дождаться удаления конфигурации [id=${id}]`, async () => {
      const response = await deleted;
      if (!response.ok()) throw new Error(`Удаление конфигурации вернуло ${response.status()}`);
    });
    this.ownConfigurationId = undefined;
    this.ownCreateRequested = false;
  }
}
