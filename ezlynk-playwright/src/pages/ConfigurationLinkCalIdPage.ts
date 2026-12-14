import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_LINK_CAL_ID as data } from '../testdata/configurationLinkCalId.js';
import { BASELINE_PROFILE_CREATION as admin } from '../testdata/baselineProfileCreation.js';
import { ConfigurationBreadcrumbsPage } from './ConfigurationBreadcrumbsPage.js';

type ConfigurationListBody = { records?: Array<{ id: number; name: string; type: string }> };

type ConfigurationLinkCalIdFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationLinkCalIdFixtures.js').test>[2]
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
 * Страница конфигурации администратора: раздел "LINKED CAL IDS" и мастер "Link Cal IDs".
 * Preconditions создают собственную конфигурацию кейса с меткой прогона мастером "Add new configuration".
 */
export class ConfigurationLinkCalIdPage extends ConfigurationBreadcrumbsPage {
  /** Имя конфигурации кейса с меткой прогона. */
  readonly configurationName = data.configurationName;

  /** Cal ID раздела "LINKED CAL IDS", записанные перед шагом 1. */
  linkedCalIdsBefore: string[] = [];

  /** Первый Cal ID списка "UNCONFIGURED CAL IDS", записанный перед шагом 1. */
  recordedCalId = '';

  /** ECM-файл конфигурации, скачанный со страницы общей конфигурации. */
  private configurationFile?: Buffer;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовому классу входа администратора).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит кнопку "Add new configuration" вкладки "CONFIGURATIONS".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon').filter({ hasText: data.addButtonText });
  }

  /**
   * Находит список Cal ID строки "UNCONFIGURED CAL IDS" вкладки "CONFIGURATIONS".
   * @returns Локатор списка Cal ID через запятую.
   */
  get unconfiguredCalIds(): Locator {
    return this.page.locator(
      'app-table-body-row.configuration-list__unconfigured .configuration-list__calId',
    );
  }

  /**
   * Находит строку конфигурации кейса в таблице вкладки "CONFIGURATIONS".
   * @returns Локатор названия конфигурации.
   */
  get ownConfigurationRow(): Locator {
    return this.page
      .locator('app-table-body-row .configuration-list__name')
      .filter({ hasText: createExactTextPattern(this.configurationName) });
  }

  /**
   * Находит кнопку 3dot раздела "LINKED CAL IDS".
   * @returns Локатор кнопки меню.
   */
  get linkedCalIdsMenuButton(): Locator {
    return this.page.locator('app-baseline-link-calid-context-menu .dropdown-icon');
  }

  /**
   * Находит открытый дропдаун меню раздела "LINKED CAL IDS".
   * @returns Локатор дропдауна.
   */
  get linkedCalIdsDropdown(): Locator {
    return this.page.locator('app-baseline-link-calid-context-menu .dropdown-container');
  }

  /**
   * Находит опцию "Link Cal IDs" в дропдауне раздела "LINKED CAL IDS".
   * @returns Локатор названия опции.
   */
  get linkCalIdsOption(): Locator {
    return this.linkedCalIdsDropdown
      .locator('app-context-menu-item .title')
      .filter({ hasText: createExactTextPattern(data.linkOption) });
  }

  /**
   * Находит Cal ID раздела "LINKED CAL IDS".
   * @returns Локатор бейджей Cal ID.
   */
  get linkedCalIds(): Locator {
    return this.page.locator('.linked-cal-id-list app-badge');
  }

  /**
   * Находит Cal ID в разделе "LINKED CAL IDS" по значению.
   * @param calId Cal ID.
   * @returns Локатор бейджа Cal ID.
   */
  getLinkedCalId(calId: string): Locator {
    return this.linkedCalIds.filter({ hasText: createExactTextPattern(calId) });
  }

  /**
   * Находит строку Cal ID в списке шага "Link Cal IDs" мастера.
   * @param calId Cal ID.
   * @returns Локатор строки списка.
   */
  getWizardCalId(calId: string): Locator {
    return this.wizardStep.locator('app-link-cal-ids li').filter({
      has: this.page.locator('.calid-name-column', { hasText: createExactTextPattern(calId) }),
    });
  }

  /**
   * Находит кнопку видимого шага мастера конфигурации по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getStepButton(text: 'Next' | 'Confirm'): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: createExactTextPattern(text) });
  }

  /**
   * Дожидается шага мастера и задержки app-button: клик раньше неё стенд молча отбрасывает.
   * @param title Заголовок ожидаемого шага.
   */
  async waitForWizardStep(title: RegExp): Promise<void> {
    await this.checkText(this.wizardStepTitle, title);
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
   * Нажимает кнопку текущего шага мастера и дожидается следующего шага.
   * @param text Текст кнопки.
   * @param nextTitle Заголовок следующего шага.
   */
  async clickStepButton(text: 'Next' | 'Confirm', nextTitle: RegExp): Promise<void> {
    await this.click(this.getStepButton(text));
    await this.waitForWizardStep(nextTitle);
  }

  /**
   * Находит общую ECM-конфигурацию стенда по имени в полном списке конфигураций.
   * @returns Маршрут страницы общей конфигурации.
   */
  async readSourceConfigurationRoute(): Promise<string> {
    return test.step(`Прочитать общую конфигурацию [имя=${data.sourceConfiguration.name}]`, async () => {
      const body = (await this.page.evaluate(
        async (url) => (await fetch(url)).json(),
        data.api.allConfigurations,
      )) as ConfigurationListBody;
      const source = (body.records ?? []).find(
        (record) =>
          record.type === data.sourceConfiguration.type &&
          data.sourceConfiguration.name.test(record.name.trim()),
      );
      if (!source)
        throw new Error(
          `Предусловие не выполнено: нет общей конфигурации ${data.sourceConfiguration.name}`,
        );
      return `${data.routes.configurations}/item/${source.id}`;
    });
  }

  /**
   * Скачивает ECM-файл общей конфигурации кнопкой "Download" её страницы (общая конфигурация не меняется).
   */
  async saveConfigurationFile(): Promise<void> {
    const route = await this.readSourceConfigurationRoute();
    await test.step(`Открыть страницу общей конфигурации [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, admin.credentials.baseUrl).href, {
        timeout: data.loadTimeoutMs,
        waitUntil: 'commit',
      });
    });
    const button = this.page.locator('app-button-icon').filter({ hasText: /^\s*Download\s*$/ });
    await test.step(`Дождаться кнопки загрузки страницы [тайм-аут=${data.loadTimeoutMs}]`, () =>
      button.waitFor({ state: 'visible', timeout: data.loadTimeoutMs }));
    const downloaded = this.page.waitForEvent('download', { timeout: data.loadTimeoutMs });
    downloaded.catch(() => undefined);
    await this.click(button);
    this.configurationFile =
      await test.step(`Прочитать скачанный файл [конфигурация=${route}]`, async () => {
        const download = await downloaded;
        const chunks: Buffer[] = [];
        for await (const chunk of await download.createReadStream()) {
          chunks.push(Buffer.from(chunk as Uint8Array));
        }
        return Buffer.concat(chunks);
      });
    await this.checkMinimum(this.configurationFile.length, 1, 'Размер файла конфигурации');
  }

  /**
   * Читает Cal ID строки "UNCONFIGURED CAL IDS" на вкладке "CONFIGURATIONS".
   * @returns Cal ID в порядке списка.
   */
  async readUnconfiguredCalIds(): Promise<string[]> {
    await this.waitFor(this.unconfiguredCalIds);
    const text = await test.step(`Прочитать список [раздел=${'UNCONFIGURED CAL IDS'}]`, () =>
      this.unconfiguredCalIds.innerText());
    return text
      .split(',')
      .map((calId) => calId.trim())
      .filter(Boolean);
  }

  /**
   * Создаёт конфигурацию кейса мастером "Add new configuration" и привязывает к ней один непривязанный Cal ID.
   */
  async createConfiguration(): Promise<void> {
    if (!this.configurationFile) throw new Error('Нет скачанного файла конфигурации');
    await this.openConfigurationsTab();
    const calId = (await this.readUnconfiguredCalIds())[data.creationCalIdIndex];
    if (!calId)
      throw new Error('В списке "UNCONFIGURED CAL IDS" нет Cal ID для новой конфигурации');
    await this.click(this.addConfigurationButton);
    await this.waitForWizardStep(data.creationSteps.name);
    await this.fill(this.nameInput, this.configurationName);
    await this.clickStepButton('Next', data.creationSteps.upload);
    const validated = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.validateEcm && response.ok(),
      { timeout: data.loadTimeoutMs },
    );
    validated.catch(() => undefined);
    const file = {
      name: data.configurationFileName,
      mimeType: 'text/csv',
      buffer: this.configurationFile,
    };
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    await test.step(`Дождаться проверки файла [файл=${file.name}]`, () => validated);
    await this.click(
      this.wizardStep.locator('app-radio').filter({ hasText: data.ecmFileRadio }).locator('.dot'),
    );
    await this.clickStepButton('Next', data.creationSteps.link);
    await this.click(this.getWizardCalId(calId));
    await this.checkClass(this.getWizardCalId(calId), /\bselected\b/);
    await this.clickStepButton('Next', data.creationSteps.privateNotes);
    await this.clickStepButton('Next', data.creationSteps.releaseNotes);
    await this.clickStepButton('Next', data.creationSteps.baselines);
    await this.clickStepButton('Next', data.creationSteps.confirm);
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.create,
      { timeout: data.loadTimeoutMs },
    );
    await this.click(this.getStepButton('Confirm'));
    await test.step(`Дождаться создания конфигурации [имя=${this.configurationName}]`, async () => {
      const response = await created;
      if (!response.ok()) throw new Error(`Создание конфигурации вернуло ${response.status()}`);
    });
    await this.checkElementCount(this.wizardStep, 0);
  }

  /**
   * Выполняет Preconditions: вход администратором, своя конфигурация "AA-901185" с меткой прогона,
   * запись первого Cal ID "UNCONFIGURED CAL IDS" и Cal ID раздела "LINKED CAL IDS", открыта страница конфигурации.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.saveConfigurationFile();
    await this.createConfiguration();
    // Первый непривязанный Cal ID читается заново, прямо перед шагом 1.
    await this.openConfigurationsTab();
    const [first] = await this.readUnconfiguredCalIds();
    if (!first) throw new Error('Список "UNCONFIGURED CAL IDS" пуст');
    this.recordedCalId = first;
    await this.waitFor(this.ownConfigurationRow);
    await this.click(this.ownConfigurationRow);
    await this.checkUrl(this.page, data.routes.configuration);
    await this.checkText(this.lastCrumb, createExactTextPattern(this.configurationName));
    await this.waitFor(this.linkedCalIds.first());
    this.linkedCalIdsBefore =
      await test.step(`Запомнить Cal ID раздела [раздел=${'LINKED CAL IDS'}]`, async () =>
        (await this.linkedCalIds.allInnerTexts()).map((calId) => calId.trim()));
    await this.checkMinimum(this.linkedCalIdsBefore.length, 1, 'Ранее привязанные Cal ID');
  }

  /**
   * Сценарий AA-901185-001: привязка непривязанного Cal ID через "Link Cal IDs".
   * @param fixtures Подготовленная страница конфигурации и текст ожидаемого результата.
   */
  static async checkCalIdLinked({
    configurationLinkCalIdPage: page,
    expectedResult,
  }: ConfigurationLinkCalIdFixtures): Promise<void> {
    // Шаг 1: 3dot раздела "LINKED CAL IDS".
    await page.click(page.linkedCalIdsMenuButton);
    await page.checkVisibility(page.linkedCalIdsDropdown, data.expected.dropdown);
    await page.checkText(
      page.linkCalIdsOption,
      createExactTextPattern(data.linkOption),
      data.expected.dropdown,
    );
    // Шаг 2: опция "Link Cal IDs".
    await page.click(page.linkCalIdsOption);
    await page.waitForWizardStep(data.linkSteps.link);
    // Шаг 3: записанный Cal ID из "UNCONFIGURED CAL IDS".
    await page.click(page.getWizardCalId(page.recordedCalId));
    await page.checkClass(page.getWizardCalId(page.recordedCalId), /\bselected\b/);
    // Шаги 4–5: Next, Next.
    await page.clickStepButton('Next', data.linkSteps.baselines);
    await page.clickStepButton('Next', data.linkSteps.confirm);
    // Шаг 6: Confirm.
    const linked = page.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        data.api.editLinks.test(new URL(response.url()).pathname),
      { timeout: data.loadTimeoutMs },
    );
    await page.click(page.getStepButton('Confirm'));
    await test.step(`Дождаться привязки Cal ID [CalId=${page.recordedCalId}]`, async () => {
      const response = await linked;
      if (!response.ok()) throw new Error(`Привязка Cal ID вернула ${response.status()}`);
    });
    await page.checkElementCount(page.wizardStep, 0);
    await page.checkVisibility(page.getLinkedCalId(page.recordedCalId), data.expected.linked);
    const shown = (await page.linkedCalIds.allInnerTexts()).map((calId) => calId.trim()).sort();
    await page.checkDeepEqual(
      shown,
      [...page.linkedCalIdsBefore, page.recordedCalId].sort(),
      'Cal ID раздела LINKED CAL IDS',
      expectedResult,
    );
  }
}
