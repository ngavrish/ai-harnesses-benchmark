import {
  expect,
  test,
  type Download,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { ADMIN_CONFIG_UPLOAD as data } from '../testdata/adminConfigUpload.js';
import { isRunName } from '../testdata/runData.js';
import { WebPageObject } from './WebPageObject.js';

type AdminConfigUploadFixtures = Parameters<
  Parameters<typeof import('../testdata/adminConfigUploadFixtures.js').test>[2]
>[0];

/** Файл конфигурации для загрузки: имя, тип и содержимое. */
type ConfigFile = { name: string; mimeType: string; buffer: Buffer };

/** Текущий файл конфигурации по данным API раздела. */
type CurrentConfig = { fileName: string | null };

/** Результат нажатия "Submit": статус ответа загрузки и сообщение ошибки сервера. */
type SubmitResult = { status: number; errorMessage: string | null };

/**
 * Проверяет, что путь адреса совпадает с путём API (без учёта регистра).
 * @param url Адрес запроса.
 * @param path Путь API в нижнем регистре.
 * @returns true при совпадении.
 */
function isApiPath(url: string, path: string): boolean {
  return new URL(url).pathname.toLowerCase() === path;
}

/**
 * Отделяет расширение от имени файла.
 * @param fileName Имя файла.
 * @returns Расширение с точкой или пустая строка.
 */
function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(dot) : '';
}

/**
 * Раздел "Admin-Configurable Functionality" (меню "Vehicle Configuration") в сессии администратора:
 * скачивание текущего файла конфигурации, загрузка нового файла и его подтверждение.
 */
export class AdminConfigUploadPage extends WebPageObject {
  /** Исходный файл конфигурации, скачанный в Preconditions, — его возвращает Cleanup. */
  private originalFile: ConfigFile | null = null;

  /** Скачивания этого теста — их удаляет Cleanup. */
  private readonly downloads: Download[] = [];

  /**
   * Связывает страницу с браузерной страницей и адресом стенда.
   * @param page Браузерная страница теста.
   * @param baseUrl Адрес AA web стенда.
   */
  constructor(
    readonly page: Page,
    readonly baseUrl: string,
  ) {
    super();
  }

  /**
   * Находит компонент раздела "Admin-Configurable Functionality".
   * @returns Локатор раздела.
   */
  get section(): Locator {
    return this.page.locator('app-config-functionality');
  }

  /**
   * Находит имя текущего файла конфигурации (ссылка на скачивание).
   * @returns Локатор имени файла.
   */
  get currentFileLink(): Locator {
    return this.section.locator('.admin-config-subtitle__link');
  }

  /**
   * Находит поле выбора файла области "Drag and drop configuration file here".
   * @returns Локатор input[type=file].
   */
  get fileInput(): Locator {
    return this.section.locator('input[type=file]');
  }

  /**
   * Находит окно подтверждения "CONFIRMATION".
   * @returns Локатор окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal');
  }

  /**
   * Находит кнопку "Confirm" окна "CONFIRMATION".
   * @returns Локатор кнопки.
   */
  get confirmButton(): Locator {
    return this.confirmModal.locator('app-button').filter({ hasText: data.texts.confirm });
  }

  /**
   * Находит кнопку "Submit" раздела.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.section.locator('app-button').filter({ hasText: data.texts.submit });
  }

  /**
   * Ожидает ответ API с путём (без учёта регистра); слушатель подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @param timeout Тайм-аут ожидания.
   * @returns Ожидание ответа.
   */
  waitForApi(path: string, method = 'GET', timeout = data.pageLoadTimeoutMs): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isApiPath(response.url(), path),
      { timeout },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Дожидается ответа API и проверяет его успешность.
   * @param pending Ожидание ответа.
   * @param name Описание запроса для отчёта.
   */
  async waitForOkResponse(pending: Promise<Response>, name: string): Promise<void> {
    const response = await test.step(`Дождаться ответа API [запрос=${name}]`, () => pending);
    if (!response.ok()) throw new Error(`${name}: HTTP ${response.status()}`);
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Читает текущий файл конфигурации через API раздела в сессии администратора.
   * @returns Имя текущего файла.
   */
  readCurrentConfig(): Promise<CurrentConfig> {
    return test.step(`Прочитать текущий файл конфигурации [api=${data.api.config}]`, async () => {
      const response = await this.page.request.get(new URL(data.api.config, this.baseUrl).href);
      if (!response.ok()) throw new Error(`GET текущая конфигурация: HTTP ${response.status()}`);
      return (await response.json()) as CurrentConfig;
    });
  }

  /**
   * Читает имя текущего файла на странице (в нижнем регистре: CSS выводит его прописными).
   * @returns Имя файла на странице.
   */
  readDisplayedFileName(): Promise<string> {
    return this.performAction(
      `Прочитать имя текущего файла [локатор=${this.currentFileLink}]`,
      async () => (await this.currentFileLink.innerText()).trim().toLowerCase(),
    );
  }

  /** Входит администратором через форму и дожидается портала. */
  async logIn(): Promise<void> {
    const { email, password } = data.admin;
    await this.goto(this.page, new URL(data.routes.login, this.baseUrl).href);
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(data.api.login, 'POST');
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await this.waitForOkResponse(login, 'POST вход администратора');
    await test.step(`Дождаться портала [адрес=${data.portalUrl.source}]`, () =>
      this.page.waitForURL(data.portalUrl, { timeout: data.pageLoadTimeoutMs }));
  }

  /** Открывает раздел "Admin-Configurable Functionality" и ждёт имени текущего файла. */
  async openSection(): Promise<void> {
    const config = this.waitForApi(data.api.config);
    await this.goto(this.page, new URL(data.routes.section, this.baseUrl).href);
    await this.waitForOkResponse(config, 'GET текущая конфигурация');
    await this.waitFor(this.currentFileLink);
    await this.waitForClickDelay();
  }

  /**
   * Скачивает текущий файл конфигурации нажатием на его имя и запоминает его как исходный.
   */
  async saveOriginalFile(): Promise<void> {
    const pendingDownload = this.page
      .waitForEvent('download', { timeout: data.pageLoadTimeoutMs })
      .then((download) => {
        this.downloads.push(download);
        return download;
      });
    pendingDownload.catch(() => undefined);
    await this.click(this.currentFileLink);
    const download =
      await test.step(`Дождаться скачивания исходного файла [путь=${data.api.download}]`, () =>
        pendingDownload);
    const name = download.suggestedFilename();
    const buffer = await test.step(`Прочитать скачанный файл [файл=${name}]`, async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of await download.createReadStream())
        chunks.push(Buffer.from(chunk as Uint8Array));
      return Buffer.concat(chunks);
    });
    if (buffer.length === 0)
      throw new Error(`Preconditions не выполнены: исходный файл ${name} пуст`);
    this.originalFile = { name, mimeType: data.mimeType, buffer };
  }

  /**
   * Возвращает исходный файл, скачанный в Preconditions.
   * @returns Исходный файл.
   */
  getOriginalFile(): ConfigFile {
    if (!this.originalFile) throw new Error('Исходный файл конфигурации не скачан');
    return this.originalFile;
  }

  /**
   * Строит файл шага 1 "AA-901233 config": копия исходного файла с другим именем.
   * @returns Файл кейса.
   */
  buildCaseFile(): ConfigFile {
    const original = this.getOriginalFile();
    return {
      name: data.formatCaseFileName(getExtension(original.name)),
      mimeType: original.mimeType,
      buffer: original.buffer,
    };
  }

  /**
   * Preconditions: вход администратором, стартовая страница — раздел "Admin-Configurable Functionality",
   * скачан исходный файл текущей конфигурации.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openSection();
    await this.saveOriginalFile();
  }

  /**
   * Выбирает файл в области "Drag and drop configuration file here" и нажимает "Confirm" в окне "CONFIRMATION".
   * @param file Загружаемый файл.
   */
  async selectConfigurationFile(file: ConfigFile): Promise<void> {
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitFor(this.confirmButton);
    await this.click(this.confirmButton);
    await this.waitFor(this.confirmModal, 'detached');
  }

  /**
   * Нажимает "Submit" и дожидается ответа на сохранение файла конфигурации.
   * @returns Статус ответа и сообщение ошибки сервера.
   */
  async submitConfigurationFile(): Promise<SubmitResult> {
    const uploaded = this.waitForApi(data.api.upload, 'POST', data.uploadTimeoutMs);
    await this.click(this.submitButton);
    const response = await test.step(`Дождаться ответа на загрузку [путь=${data.api.upload}]`, () =>
      uploaded);
    if (response.ok()) return { status: response.status(), errorMessage: null };
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    return {
      status: response.status(),
      errorMessage: body?.message ?? `HTTP ${response.status()}`,
    };
  }

  /**
   * Дожидается, что имя текущего файла на странице сменится на ожидаемое (несовпадение покажет проверка).
   * @param expected Ожидаемое имя в нижнем регистре.
   */
  async waitForDisplayedFileName(expected: string): Promise<void> {
    await test.step(`Дождаться имени текущего файла [ожидается=${expected}]`, async () => {
      await expect
        .poll(async () => (await this.currentFileLink.innerText()).trim().toLowerCase(), {
          timeout: data.uploadTimeoutMs,
        })
        .toBe(expected)
        .catch(() => undefined);
    });
  }

  /**
   * Шаги 1–2 и пункт 2.1: загружает "AA-901233 config", нажимает "Confirm" и "Submit"; сверяет успешный
   * ответ без сообщения об ошибке и имя текущего файла на странице.
   * @param expectedResult Пункт ожидаемого результата 2.1.
   */
  async checkCaseFileAccepted(expectedResult: string): Promise<void> {
    const caseFile = this.buildCaseFile();
    const expectedName = caseFile.name.toLowerCase();
    await this.selectConfigurationFile(caseFile);
    const { status, errorMessage } = await this.submitConfigurationFile();
    if (errorMessage === null) await this.waitForDisplayedFileName(expectedName);
    await this.checkDeepEqual(
      {
        accepted: status >= 200 && status < 300,
        errorMessage,
        displayedName: await this.readDisplayedFileName(),
      },
      { accepted: true, errorMessage: null, displayedName: expectedName },
      `2.1 Загрузка файла ${caseFile.name}: ответ без ошибки и имя текущего файла (HTTP ${status})`,
      expectedResult,
    );
  }

  /**
   * Шаг 3 и пункт 3.1: обновляет страницу и сверяет имя текущего файла.
   * @param expectedResult Пункт ожидаемого результата 3.1.
   */
  async checkNameAfterReload(expectedResult: string): Promise<void> {
    const expectedName = this.buildCaseFile().name.toLowerCase();
    const config = this.waitForApi(data.api.config);
    await test.step(`Открыть страницу повторно [адрес=${data.routes.section}]`, () =>
      this.page.reload());
    await this.waitForOkResponse(config, 'GET текущая конфигурация после обновления');
    await this.waitFor(this.currentFileLink);
    await this.checkEqual(
      await this.readDisplayedFileName(),
      expectedName,
      '3.1 Имя текущего файла после обновления страницы',
      expectedResult,
    );
  }

  /** Cleanup: если текущим стал файл прогона — загружает исходный файл, "Confirm" и "Submit". */
  async restoreOriginalFile(): Promise<void> {
    if (!this.originalFile) return;
    const { fileName } = await this.readCurrentConfig();
    if (!fileName || !isRunName(fileName.slice(0, fileName.length - getExtension(fileName).length)))
      return;
    await this.openSection();
    await this.selectConfigurationFile(this.originalFile);
    const { errorMessage } = await this.submitConfigurationFile();
    if (errorMessage !== null)
      throw new Error(
        `Cleanup: исходный файл ${this.originalFile.name} не загружен: ${errorMessage}`,
      );
    await this.waitForDisplayedFileName(this.originalFile.name.toLowerCase());
  }

  /** Cleanup: удаляет только файлы, скачанные в этом тесте. */
  async clearDownloadedFiles(): Promise<void> {
    await test.step(`Очистить скачанные файлы [файлов=${this.downloads.length}]`, async () => {
      for (const download of this.downloads.splice(0)) await download.delete();
    });
  }

  /** Cleanup: возвращает исходный файл конфигурации и удаляет скачанные файлы. */
  async cleanCase(): Promise<void> {
    try {
      await this.restoreOriginalFile();
    } finally {
      await this.clearDownloadedFiles();
    }
  }

  /**
   * Сценарий AA-901233-001: загрузить "AA-901233 config", подтвердить, отправить и обновить страницу.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkConfigFileUpload({
    adminConfigUploadPage: page,
    expectedResult,
  }: AdminConfigUploadFixtures): Promise<void> {
    // Шаги 1–2 (2.1): загрузить файл, "Confirm", "Submit".
    await page.checkCaseFileAccepted(data.expectedAccepted);
    // Шаг 3 (3.1): обновить страницу.
    await page.checkNameAfterReload(expectedResult);
  }
}
