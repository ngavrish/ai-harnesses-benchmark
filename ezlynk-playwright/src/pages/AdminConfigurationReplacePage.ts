import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ADMIN_CONFIGURATION_REPLACE as data } from '../testdata/adminConfigurationReplace.js';
import { WebPageObject } from './WebPageObject.js';

type AdminConfigurationReplaceFixtures = Parameters<
  Parameters<typeof import('../testdata/adminConfigurationReplaceFixtures.js').test>[2]
>[0];

/** Запись списка конфигураций администратора из API. */
type ConfigurationRecord = { id: number; name: string; type: string };

/** Файл, загружаемый в поле мастера. */
type CsvFile = { name: string; mimeType: string; buffer: Buffer };

/** Сведения об исходном файле конфигурации, записанные до шага 1. */
type OriginalFileInfo = { configurationId: number; fileName: string; uploaded: string };

/**
 * Экранирует строку для точного совпадения в регулярном выражении.
 * @param value Исходная строка.
 * @returns Строка, безопасная для RegExp.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Страница конфигурации администратора и мастер "Replace configuration". */
export class AdminConfigurationReplacePage extends WebPageObject {
  /** Исходный файл конфигурации, записанный в Preconditions. */
  original?: OriginalFileInfo;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит видимый шаг мастера.
   * @returns Локатор текущего шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага мастера.
   * @returns Локатор заголовка шага.
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку 3dot страницы конфигурации.
   * @returns Локатор кнопки меню.
   */
  get menuButton(): Locator {
    return this.page.locator('app-baseline-configuration-context-menu .dropdown-icon');
  }

  /**
   * Находит опцию "Replace configuration" дропдауна 3dot.
   * @returns Локатор опции.
   */
  get replaceOption(): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: data.replaceOption });
  }

  /**
   * Находит раздел "CONFIGURATION FILE" страницы конфигурации.
   * @returns Локатор раздела.
   */
  get configurationFileSection(): Locator {
    return this.page.locator('app-panel').filter({ hasText: data.configurationFileSection });
  }

  /**
   * Находит имя файла в разделе "CONFIGURATION FILE".
   * @returns Локатор имени файла.
   */
  get configurationFileName(): Locator {
    return this.configurationFileSection.locator('app-pair-content .truncated-text-inner');
  }

  /**
   * Находит строку "Uploaded: <дата>" в разделе "CONFIGURATION FILE".
   * @returns Локатор строки даты загрузки.
   */
  get uploadedDate(): Locator {
    return this.configurationFileSection.getByText(data.uploadedPrefix);
  }

  /**
   * Находит видимый шаг мастера с заданным заголовком.
   * @param title Заголовок шага.
   * @returns Локатор шага.
   */
  getWizardStep(title: RegExp): Locator {
    return this.wizardStep.filter({
      has: this.page.locator('app-modal-title .title', { hasText: title }),
    });
  }

  /**
   * Находит кнопку шага мастера по тексту.
   * @param stepTitle Заголовок шага, которому принадлежит кнопка.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getWizardButton(stepTitle: RegExp, text: 'Next' | 'Submit'): Locator {
    return this.getWizardStep(stepTitle)
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
  }

  /**
   * Находит имя файла в разделе "CONFIGURATION FILE" по точному тексту.
   * @param fileName Имя файла.
   * @returns Локатор имени файла.
   */
  getConfigurationFile(fileName: string): Locator {
    return this.configurationFileName.filter({
      hasText: new RegExp(`^\\s*${formatRegExpLiteral(fileName)}\\s*$`),
    });
  }

  /**
   * Выполняет вход администратором.
   */
  async logIn(): Promise<void> {
    const { baseUrl, adminEmail, adminPassword } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), adminEmail, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), adminPassword, {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает вкладку "CONFIGURATIONS" и читает список конфигураций из ответа API.
   * @returns Записи списка конфигураций.
   */
  async openConfigurations(): Promise<ConfigurationRecord[]> {
    return test.step(`Открыть вкладку CONFIGURATIONS [путь=${data.routes.configurations}]`, async () => {
      // Слушатель — после commit: иначе ловится запрос старого документа.
      await this.page.goto(new URL(data.routes.configurations, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
        waitUntil: 'commit',
      });
      const response = await this.page.waitForResponse(
        (item) =>
          item.request().method() === 'GET' &&
          new URL(item.url()).pathname === data.api.list &&
          item.ok(),
        { timeout: data.loginTimeoutMs },
      );
      const body = (await response.json()) as { records: ConfigurationRecord[] };
      await this.waitFor(
        this.page.locator('app-button-icon').filter({ hasText: data.addButtonText }),
      );
      return body.records;
    });
  }

  /**
   * Открывает страницу конфигурации по идентификатору.
   * @param id Идентификатор конфигурации.
   */
  async openConfiguration(id: number): Promise<void> {
    await test.step(`Открыть страницу конфигурации [id=${id}]`, async () => {
      await this.page.goto(new URL(`${data.routes.item}${id}`, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.configurationFileName);
  }

  /**
   * Нажимает кнопку шага и дожидается следующего шага; повторяет нажатие, если стенд его проглотил.
   * @param stepTitle Заголовок текущего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async clickNext(stepTitle: RegExp, nextTitle: RegExp): Promise<void> {
    for (let attempt = 1; attempt <= data.attempts; attempt++) {
      await this.click(this.getWizardButton(stepTitle, 'Next'));
      const opened =
        await test.step(`Дождаться шага мастера [шаг=${nextTitle}, попытка=${attempt}]`, () =>
          this.getWizardStep(nextTitle)
            .waitFor({ timeout: data.requestTimeoutMs / data.attempts })
            .then(() => true)
            .catch(() => false));
      if (opened) break;
    }
    await this.checkText(this.wizardStepTitle, nextTitle);
  }

  /**
   * Загружает CSV-файл в поле шага мастера и дожидается успешной проверки файла стендом.
   * @param stepTitle Заголовок шага с полем загрузки.
   * @param file Загружаемый файл.
   * @param selectEcm Выбрать ли тип "ECM FILE" (есть только в мастере добавления).
   */
  async selectEcmFile(stepTitle: RegExp, file: CsvFile, selectEcm: boolean): Promise<void> {
    const step = this.getWizardStep(stepTitle);
    const uploader = step.locator('app-file-uploader');
    const errorModal = this.page.getByText(data.somethingWentWrong);
    const okButton = this.page.locator('app-button, button').filter({ hasText: /^\s*OK\s*$/ });
    let response: Response | undefined;
    for (let attempt = 1; attempt <= data.attempts && !response; attempt++) {
      const validated = this.page
        .waitForResponse((item) => new URL(item.url()).pathname === data.api.validateEcm, {
          timeout: data.requestTimeoutMs,
        })
        .catch(() => undefined);
      // Стенд иногда роняет загрузку файла окном "Ooops! Something went wrong" — тогда загрузка повторяется.
      const failed = errorModal
        .waitFor({ timeout: data.requestTimeoutMs })
        .then(() => undefined)
        .catch(() => undefined);
      await test.step(`Выбрать файл конфигурации [файл=${file.name}, попытка=${attempt}]`, () =>
        uploader.locator('input[type="file"]').setInputFiles(file));
      if (selectEcm && attempt === 1) {
        // Клик по самому app-radio радиокнопку не выбирает — нажимается подпись.
        const ecmOption = step.locator('app-radio label').filter({ hasText: data.ecmFileOption });
        await this.click(ecmOption);
        await this.checkCheckbox(ecmOption.locator('input[type="radio"]'));
      }
      response = await test.step(`Дождаться проверки файла [api=${data.api.validateEcm}]`, () =>
        Promise.race([validated, failed]));
      if (!response && attempt < data.attempts) {
        await this.click(okButton);
        await this.click(uploader.locator('.remove-icon'));
      }
    }
    if (!response) throw new Error(`Стенд не проверил файл ${file.name}`);
    const body = (await response.json()) as { isSuccess: boolean };
    await this.checkEqual(body.isSuccess, true, `Проверка ECM-файла ${file.name} стендом`);
  }

  /**
   * Создаёт собственную ECM-конфигурация кейса мастером "Add new configuration".
   * @returns Идентификатор созданной конфигурации.
   */
  async createConfiguration(): Promise<number> {
    const titles = data.addStepTitles;
    await this.click(this.page.locator('app-button-icon').filter({ hasText: data.addButtonText }));
    await this.checkText(this.wizardStepTitle, titles.name);
    await this.fill(
      this.getWizardStep(titles.name).locator('input[name="name"]'),
      data.configurationName,
    );
    await this.clickNext(titles.name, titles.upload);
    await this.selectEcmFile(titles.upload, data.originalFile, true);
    await this.clickNext(titles.upload, titles.calIds);
    await this.clickNext(titles.calIds, titles.notes);
    await this.clickNext(titles.notes, titles.releaseNotes);
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.create,
      { timeout: data.requestTimeoutMs },
    );
    await this.click(this.getWizardButton(titles.releaseNotes, 'Submit'));
    const response =
      await test.step(`Дождаться создания конфигурации [api=${data.api.create}]`, () => created);
    await this.checkEqual(response.status(), 200, 'Статус создания конфигурации');
    const record = (await this.openConfigurations()).find(
      (item) => item.name === data.configurationName,
    );
    if (!record) throw new Error(`Конфигурация "${data.configurationName}" не создана`);
    return record.id;
  }

  /**
   * Скачивает исходный файл конфигурации и записывает его имя и дату "Uploaded".
   * @param configurationId Идентификатор конфигурации.
   * @returns Сведения об исходном файле.
   */
  async recordOriginalFile(configurationId: number): Promise<OriginalFileInfo> {
    const fileName = data.originalFile.name;
    await this.checkText(this.configurationFileName, fileName);
    const downloaded = this.page.waitForEvent('download', { timeout: data.requestTimeoutMs });
    await this.click(this.configurationFileSection.getByText(data.downloadText));
    const download =
      await test.step(`Дождаться скачивания исходного файла [файл=${fileName}]`, async () => {
        const item = await downloaded;
        await item.path();
        return item;
      });
    await this.checkEqual(download.suggestedFilename(), fileName, 'Имя скачанного исходного файла');
    const uploaded = (await this.uploadedDate.innerText()).trim();
    return { configurationId, fileName, uploaded };
  }

  /**
   * Возвращает текущую дату браузера в формате "Uploaded" (MM/DD/YYYY).
   * @returns Дата браузера.
   */
  async readBrowserDate(): Promise<string> {
    return this.page.evaluate(() =>
      new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }),
    );
  }

  /**
   * Удаляет конфигурацию на её странице: 3dot → "Delete configuration" → "Delete".
   * @param record Запись конфигурации из списка.
   */
  async deleteConfiguration(record: ConfigurationRecord): Promise<void> {
    await this.openConfiguration(record.id);
    await this.click(this.menuButton);
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.deleteOption }),
    );
    await this.waitFor(
      this.page.locator('app-modal-title').filter({ hasText: data.deleteModalTitle }),
    );
    const deleted = this.page
      .waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === `${data.api.delete}${record.id}`,
        { timeout: data.requestTimeoutMs },
      )
      .then((response) => {
        if (!response.ok()) throw new Error(`DELETE конфигурации вернул ${response.status()}`);
      });
    const failed = this.page
      .locator('app-modal-title')
      .filter({ hasText: data.requestNotCompleted })
      .waitFor({ timeout: data.requestTimeoutMs })
      .then(() => {
        throw new Error('Стенд показал "REQUEST NOT COMPLETED"');
      });
    // Проигравшая гонку ветка не должна стать необработанным отказом.
    deleted.catch(() => undefined);
    failed.catch(() => undefined);
    await this.click(
      this.page.locator('app-modal-footer app-button').filter({ hasText: /^\s*Delete\s*$/ }),
    );
    await test.step(`Дождаться удаления конфигурации [id=${record.id}]`, () =>
      Promise.race([deleted, failed]));
  }

  /**
   * Удаляет все конфигурации с именем кейса текущего прогона; повторяет при сбое и проверяет, что их нет.
   */
  async deleteCaseConfigurations(): Promise<void> {
    for (let attempt = 1; attempt <= data.attempts; attempt++) {
      try {
        // Чтение списка тоже внутри повтора: после сбоя стенда список иногда не приходит.
        const leftovers = (await this.openConfigurations()).filter(
          (record) => record.name === data.configurationName,
        );
        if (!leftovers.length) return;
        for (const record of leftovers) await this.deleteConfiguration(record);
      } catch (error) {
        if (attempt === data.attempts) throw error;
      }
    }
    const records = await this.openConfigurations();
    await this.checkUndefined(
      records.find((record) => record.name === data.configurationName),
      `Конфигурация "${data.configurationName}" удалена`,
    );
  }

  /**
   * Выполняет Preconditions: вход администратором, собственная ECM-конфигурация "AA-901192" с меткой прогона,
   * открыта её страница, исходный файл скачан, его имя и дата "Uploaded" записаны.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseConfigurations();
    await this.openConfigurations();
    const configurationId = await this.createConfiguration();
    await this.openConfiguration(configurationId);
    await this.checkTextContains(
      this.page.locator('app-configuration-view'),
      data.configurationName,
    );
    this.original = await this.recordOriginalFile(configurationId);
    await this.checkPatternAbsent(
      this.original.fileName,
      new RegExp(`^${formatRegExpLiteral(data.replacementFile.name)}$`),
      'Имя исходного файла отличается от файла замены',
    );
  }

  /**
   * Сценарий AA-901192-001: замена файла конфигурации и раздел "CONFIGURATION FILE" после замены.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfigurationReplaced({
    adminConfigurationReplacePage: page,
    expectedResult,
  }: AdminConfigurationReplaceFixtures): Promise<void> {
    const original = page.original;
    if (!original) throw new Error('Preconditions не записали исходный файл конфигурации');
    const titles = data.replaceStepTitles;
    const replacement = data.replacementFile;
    // Шаг 1: кнопка 3dot → 1.1 дропдаун с опцией "Replace configuration".
    await page.click(page.menuButton);
    await page.checkVisibility(page.replaceOption, data.expected.dropdownOpened);
    // Шаг 2: "Replace configuration" → окно "1. REPLACE CONFIGURATION".
    await page.click(page.replaceOption);
    await page.checkText(page.wizardStepTitle, titles.upload);
    // Шаги 3–4: файл замены и Next.
    await page.selectEcmFile(titles.upload, replacement, false);
    await page.clickNext(titles.upload, titles.adjust);
    // Шаг 5: Next без изменения значений. На стенде для конфигурации без затронутых baseline-профилей
    // окон "4. BASELINE PROCESSING DETAILS" и "5. CONFIRM UPDATE" нет: подтверждение — "Submit" шага
    // "3. RELEASE NOTES" (шаг 6).
    await page.clickNext(titles.adjust, titles.releaseNotes);
    const replaced = page.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname ===
          `${data.api.delete}${original.configurationId}${data.api.replaceSuffix}`,
      { timeout: data.requestTimeoutMs },
    );
    const dateBefore = await page.readBrowserDate();
    await page.click(page.getWizardButton(titles.releaseNotes, 'Submit'));
    const response =
      await test.step(`Дождаться замены конфигурации [id=${original.configurationId}]`, () =>
        replaced);
    await page.checkEqual(response.ok(), true, 'Статус замены конфигурации');
    // Замена удаляет прежнюю конфигурацию и открывает страницу новой (ответ заказчика F.83).
    await test.step(`Дождаться страницы новой конфигурации [прежний_id=${original.configurationId}]`, () =>
      page.page.waitForURL(
        (url) =>
          url.pathname.startsWith(data.routes.item) &&
          !url.pathname.endsWith(`/${original.configurationId}`),
        { timeout: data.requestTimeoutMs },
      ));
    const dateAfter = await page.readBrowserDate();
    const dates = [dateBefore, dateAfter].map(formatRegExpLiteral).join('|');
    // 6.1: новое имя файла и новая дата "Uploaded"; прежний файл не отображается.
    await page.checkText(page.configurationFileName, replacement.name, data.expected.fileReplaced);
    await page.checkText(
      page.uploadedDate,
      new RegExp(`^\\s*${data.uploadedPrefix}\\s*(${dates})\\s*$`),
      data.expected.fileReplaced,
    );
    await page.checkElementCount(page.getConfigurationFile(original.fileName), 0, expectedResult);
  }
}
