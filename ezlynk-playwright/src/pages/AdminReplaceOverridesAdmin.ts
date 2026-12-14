import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { ADMIN_REPLACE_OVERRIDES_MAPS as data } from '../testdata/adminReplaceOverridesMaps.js';
import { BASELINE_PROFILE_CREATION as admin } from '../testdata/baselineProfileCreation.js';
import { isRunName } from '../testdata/runData.js';
import { ConfigurationRelinkCalIdPage } from './ConfigurationRelinkCalIdPage.js';

/** Запись списка конфигураций администратора (GET /api/admin/ECUProfile/Configuration/list). */
type ConfigurationRecord = { id: number; name: string; calIds?: string[] };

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
 * Администратор кейса AA-901193-001 (отдельный контекст браузера): config_1 — своя default ECM-конфигурация
 * с меткой прогона, к которой перепривязан Cal ID R672350BTR; её замена файлом с переименованной мапой
 * по 5 шагам визарда кейса; Cleanup — возврат Cal ID общей конфигурации и удаление своих.
 */
export class AdminReplaceOverridesAdmin extends ConfigurationRelinkCalIdPage {
  /** Имя config_1 с меткой прогона. */
  override readonly configurationName = data.configurationName;

  /** Id общей конфигурации, к которой изначально привязан Cal ID. */
  private sourceConfigurationId: number | undefined;

  /** Исходный CSV общей конфигурации. */
  private originalFile?: Buffer;

  /** CSV замены: исходный файл с переименованной мапой. */
  private replaceFile?: Buffer;

  /** Был ли Cal ID перепривязан к своей конфигурации (Cleanup возвращает привязку). */
  calIdRelinked = false;

  /** Id конфигурации, созданной заменой config_1. */
  replacedConfigurationId: number | undefined;

  /**
   * Связывает объект кейса с браузерной страницей администратора.
   * @param page Страница администратора в отдельном контексте.
   * @param browser Браузер теста (нужен базовому классу).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит строку Cal ID кейса в шаге "Link Cal IDs" открытого визарда.
   * @returns Локатор строки списка.
   */
  get caseCalIdItem(): Locator {
    return this.getWizardCalId(data.calId);
  }

  /**
   * Находит вариант "Yes" поля подтверждения релинка в строке Cal ID кейса.
   * @returns Локатор радиокнопки.
   */
  get relinkYesRadio(): Locator {
    return this.caseCalIdItem
      .locator('.calid-relink-column__controls app-radio')
      .filter({ hasText: data.texts.relinkYes });
  }

  /**
   * Находит опцию "Replace configuration" открытого дропдауна 3dot страницы конфигурации.
   * @returns Локатор опции.
   */
  get replaceOption(): Locator {
    return this.getConfigurationOption(data.texts.replaceOption);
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
   * Нажимает "Next" и дожидается следующего шага визарда (окно проверки Baseline-профилей закрывается само).
   * @param nextTitle Заголовок следующего шага.
   */
  async clickWizardNext(nextTitle: RegExp): Promise<void> {
    await this.click(this.getWizardFooterButton('Next'));
    await test.step(`Дождаться шага визарда [шаг=${nextTitle}]`, async () => {
      await this.wizardStepTitle
        .filter({ hasText: nextTitle })
        .waitFor({ timeout: data.slowApiTimeoutMs });
    });
    await this.waitForWizardStep(nextTitle);
  }

  /**
   * Читает список конфигураций администратора из API.
   * @returns Записи конфигураций.
   */
  async readConfigurations(): Promise<ConfigurationRecord[]> {
    return test.step(`Прочитать список конфигураций [api=${data.api.configurationList}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.configurationList, admin.credentials.baseUrl).href,
        { timeout: data.loadTimeoutMs },
      );
      if (!response.ok())
        throw new Error(`GET ${data.api.configurationList}: HTTP ${response.status()}`);
      return ((await response.json()) as { records: ConfigurationRecord[] }).records;
    });
  }

  /**
   * Находит конфигурацию по точному имени.
   * @param name Имя конфигурации.
   * @returns Запись конфигурации либо undefined.
   */
  async findConfiguration(name: string): Promise<ConfigurationRecord | undefined> {
    return (await this.readConfigurations()).find((record) => record.name === name);
  }

  /**
   * Открывает страницу конфигурации по id.
   * @param id Идентификатор конфигурации.
   */
  async openConfiguration(id: number): Promise<void> {
    const route = data.buildConfigurationRoute(id);
    await test.step(`Открыть страницу конфигурации [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, admin.credentials.baseUrl).href, {
        timeout: data.loadTimeoutMs,
        waitUntil: 'commit',
      });
    });
    await this.waitFor(this.configurationMenuButton);
  }

  /**
   * Скачивает CSV общей конфигурации Cal ID R672350BTR и готовит файл замены с переименованной мапой.
   */
  async saveSourceFiles(): Promise<void> {
    const source = await this.findConfiguration(data.sourceConfigurationName);
    if (!source) throw new Error(`Нет конфигурации "${data.sourceConfigurationName}"`);
    this.sourceConfigurationId = source.id;
    await this.openConfiguration(source.id);
    const button = this.page.locator('app-button-icon').filter({ hasText: data.texts.download });
    await this.waitForButtonDelay(button);
    const downloaded = this.page.waitForEvent('download', { timeout: data.loadTimeoutMs });
    downloaded.catch(() => undefined);
    await this.click(button);
    const original =
      await test.step(`Прочитать скачанный файл [конфигурация=${data.sourceConfigurationName}]`, async () => {
        const download = await downloaded;
        const chunks: Buffer[] = [];
        for await (const chunk of await download.createReadStream()) {
          chunks.push(Buffer.from(chunk as Uint8Array));
        }
        return Buffer.concat(chunks);
      });
    const text = original.toString('latin1');
    await this.checkPattern(text, data.renamedMapLine, `Строка мапы "${data.renamedMap}" в CSV`);
    this.originalFile = original;
    this.replaceFile = Buffer.from(
      text.replace(data.renamedMapLine, `$1${data.renamedMapNew},`),
      'latin1',
    );
  }

  /**
   * Возвращает id общей конфигурации, прочитанный при подготовке.
   * @returns Идентификатор конфигурации.
   */
  get knownSourceConfigurationId(): number {
    if (this.sourceConfigurationId === undefined)
      throw new Error(`Не найдена конфигурация "${data.sourceConfigurationName}"`);
    return this.sourceConfigurationId;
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
   * Preconditions: создаёт config_1 мастером "Add new configuration" и перепривязывает к ней Cal ID.
   */
  async createOwnConfiguration(): Promise<void> {
    if (!this.originalFile) throw new Error('Нет скачанного файла конфигурации');
    await this.openConfigurationsTab();
    await this.click(
      this.page.locator('app-button-icon').filter({ hasText: data.texts.addConfiguration }),
    );
    await this.waitForWizardStep(data.creationSteps.name);
    await this.fill(this.nameInput, this.configurationName);
    await this.clickWizardNext(data.creationSteps.upload);
    const validated = this.page.waitForResponse(
      (response) => checkResponseTarget(response, 'GET', data.api.validateEcm) && response.ok(),
      { timeout: data.loadTimeoutMs },
    );
    validated.catch(() => undefined);
    const file = { name: data.originalFileName, mimeType: 'text/csv', buffer: this.originalFile };
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    await test.step(`Дождаться проверки файла [файл=${file.name}]`, () => validated);
    await this.click(
      this.wizardStep.locator('app-radio').filter({ hasText: data.texts.ecmFile }).locator('.dot'),
    );
    await this.clickWizardNext(data.creationSteps.link);
    await this.selectRelinkedCalId();
    await this.clickWizardNext(data.creationSteps.privateNotes);
    await this.clickWizardNext(data.creationSteps.releaseNotes);
    await this.clickWizardNext(data.creationSteps.baselines);
    await this.clickWizardNext(data.creationSteps.confirm);
    const created = this.page.waitForResponse(
      (response) => checkResponseTarget(response, 'POST', data.api.createConfiguration),
      { timeout: data.slowApiTimeoutMs },
    );
    await this.click(this.getWizardFooterButton('Confirm'));
    this.calIdRelinked = true;
    await test.step(`Дождаться создания конфигурации [имя=${this.configurationName}]`, async () => {
      const response = await created;
      if (!response.ok()) throw new Error(`Создание конфигурации вернуло ${response.status()}`);
    });
    const own = await this.findConfiguration(this.configurationName);
    await this.checkDeepEqual(own?.calIds, [data.calId], 'Cal ID config_1');
  }

  /**
   * Открывает страницу config_1 (стартовая страница шагов кейса).
   */
  async openOwnConfiguration(): Promise<void> {
    const own = await this.findConfiguration(this.configurationName);
    if (!own) throw new Error(`Нет конфигурации "${this.configurationName}"`);
    await this.openConfiguration(own.id);
    await this.checkText(this.lastCrumb, createExactTextPattern(this.configurationName));
  }

  /**
   * Шаги 3–6 кейса: в "1. REPLACE CONFIGURATION" загружает файл замены, нажимает Next в окнах 1–4 и
   * "Confirm" в "5. CONFIRM UPDATE"; запоминает id конфигурации, созданной заменой.
   */
  async submitReplacement(): Promise<void> {
    if (!this.replaceFile) throw new Error('Нет файла замены конфигурации');
    await this.waitForWizardStep(data.replaceSteps.replace);
    const validated = this.page.waitForResponse(
      (response) => checkResponseTarget(response, 'GET', data.api.validateEcm) && response.ok(),
      { timeout: data.loadTimeoutMs },
    );
    validated.catch(() => undefined);
    const file = { name: data.replaceFileName, mimeType: 'text/csv', buffer: this.replaceFile };
    await test.step(`Выбрать файл замены [файл=${file.name}]`, () =>
      this.wizardStep.locator('input[type="file"]').setInputFiles(file));
    await test.step(`Дождаться проверки файла [файл=${file.name}]`, () => validated);
    await this.clickWizardNext(data.replaceSteps.adjust);
    await this.clickWizardNext(data.replaceSteps.releaseNotes);
    await this.clickWizardNext(data.replaceSteps.baselines);
    await this.clickWizardNext(data.replaceSteps.confirm);
    const replaced = this.page.waitForResponse(
      (response) => checkResponseTarget(response, 'PUT', data.api.replace),
      { timeout: data.slowApiTimeoutMs },
    );
    await this.click(this.getWizardFooterButton('Confirm'));
    const body =
      await test.step(`Дождаться замены конфигурации [имя=${this.configurationName}]`, async () => {
        const response = await replaced;
        if (!response.ok()) throw new Error(`Замена конфигурации вернула ${response.status()}`);
        return (await response.json()) as { id?: number };
      });
    if (typeof body.id !== 'number') throw new Error('Ответ замены конфигурации без id');
    this.replacedConfigurationId = body.id;
    await this.checkElementCount(this.wizardStep, 0);
  }

  /**
   * Возвращает id конфигурации, созданной заменой config_1.
   * @returns Идентификатор новой конфигурации.
   */
  get knownReplacedConfigurationId(): number {
    if (this.replacedConfigurationId === undefined) throw new Error('Замена config_1 не выполнена');
    return this.replacedConfigurationId;
  }

  /**
   * Cleanup: если Cal ID привязан не к исходной конфигурации, возвращает его через "Link Cal IDs" →
   * "Relink" → "Yes" → Next → Next → "Confirm" на странице исходной конфигурации.
   */
  async restoreCalIdLink(): Promise<void> {
    if (!this.calIdRelinked) return;
    const sourceId = this.knownSourceConfigurationId;
    const source = (await this.readConfigurations()).find((record) => record.id === sourceId);
    if (source?.calIds?.includes(data.calId)) {
      this.calIdRelinked = false;
      return;
    }
    await this.openConfiguration(sourceId);
    await this.click(this.linkedCalIdsMenuButton);
    await this.click(this.linkCalIdsOption);
    await this.waitForWizardStep(data.linkSteps.link);
    await this.selectRelinkedCalId();
    await this.clickWizardNext(data.linkSteps.baselines);
    await this.clickWizardNext(data.linkSteps.confirm);
    const linked = this.page.waitForResponse(
      (response) => checkResponseTarget(response, 'PUT', data.api.editLinks),
      { timeout: data.slowApiTimeoutMs },
    );
    await this.click(this.getWizardFooterButton('Confirm'));
    await test.step(`Дождаться возврата Cal ID [CalId=${data.calId}]`, async () => {
      const response = await linked;
      if (!response.ok()) throw new Error(`Возврат Cal ID вернул ${response.status()}`);
    });
    const restored = (await this.readConfigurations()).find((record) => record.id === sourceId);
    await this.checkContains(restored?.calIds ?? [], data.calId, 'Cal ID исходной конфигурации');
    this.calIdRelinked = false;
  }

  /**
   * Cleanup: удаляет свои конфигурации текущего прогона без привязанных Cal ID.
   */
  async deleteOwnConfigurations(): Promise<void> {
    const own = (await this.readConfigurations()).filter(
      (record) =>
        record.name.startsWith(data.configurationBaseName) &&
        isRunName(record.name) &&
        !record.calIds?.length,
    );
    for (const record of own) {
      await this.openConfiguration(record.id);
      await this.click(this.configurationMenuButton);
      await this.click(this.getConfigurationOption(data.texts.deleteConfigurationOption));
      await this.waitForButtonDelay(this.deleteConfirmButton);
      const deleted = this.page.waitForResponse(
        (response) => checkResponseTarget(response, 'DELETE', data.api.deleteConfiguration),
        { timeout: data.loadTimeoutMs },
      );
      await this.click(this.deleteConfirmButton);
      await test.step(`Дождаться удаления конфигурации [имя=${record.name}]`, async () => {
        const response = await deleted;
        if (!response.ok()) throw new Error(`Удаление конфигурации вернуло ${response.status()}`);
      });
    }
  }
}
