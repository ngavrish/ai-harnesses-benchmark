import { extname } from 'node:path';
import { test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { FILE_CORRECTIONS_REMOVED_CAL_ID as data } from '../testdata/fileCorrectionsRemovedCalId.js';
import { createRunName } from '../testdata/runData.js';
import { FileCorrectionsUploadPage } from './FileCorrectionsUploadPage.js';

type FileCorrectionsRemovedCalIdFixtures = Parameters<
  Parameters<typeof import('../testdata/fileCorrectionsRemovedCalIdFixtures.js').test>[2]
>[0];

/** Ответ списка public-профилей Cal ID (используемые поля). */

/**
 * Кейс AA-901227-001: администратор загружает в блок "PERFORM FILE CORRECTIONS PARAMETER" копию файла без
 * Cal ID F_SUPERDUTY_1112_67LCA, техник A в отдельной сессии открывает страницу профиля "AAT-REAL ECMTCM 1"
 * и видит опцию "Perform file corrections".
 */
export class FileCorrectionsRemovedCalIdPage extends FileCorrectionsUploadPage {
  /** Отдельная сессия техника A. */
  private technicianContext?: BrowserContext;

  /** Страница техника A. */
  private technicianPageValue?: Page;

  /** Число записей Cal ID, удалённых из копии файла. */
  removedRecords = 0;

  /**
   * Возвращает страницу техника A.
   * @returns Браузерная страница отдельной сессии техника A.
   */
  get technicianPage(): Page {
    if (!this.technicianPageValue) throw new Error('Сессия техника A не открыта');
    return this.technicianPageValue;
  }

  /**
   * Находит блок калибровочного файла профиля по заголовку.
   * @param header Заголовок блока ("ECM CALIBRATION FILE" или "TCM CALIBRATION FILE").
   * @returns Локатор блока.
   */
  getCalibrationBlock(header: string): Locator {
    return this.technicianPage.locator('app-panel.panel-calibration app-panel-body').filter({
      has: this.technicianPage.locator('app-panel-header', { hasText: header }),
    });
  }

  /**
   * Находит строку опции "Perform file corrections" блока калибровочного файла.
   * @param header Заголовок блока.
   * @returns Локатор строки опции.
   */
  getCorrectionsItem(header: string): Locator {
    return this.getCalibrationBlock(header).locator('app-pair.file-corrections__item');
  }

  /**
   * Находит переключатель опции "Perform file corrections" блока калибровочного файла.
   * @param header Заголовок блока.
   * @returns Локатор поля переключателя.
   */
  getCorrectionsSwitch(header: string): Locator {
    return this.getCorrectionsItem(header).locator('app-round-switch input[type="checkbox"]');
  }

  /**
   * Выполняет Preconditions: вход администратора, раздел "ECU Profile Parameters", скачивание исходного файла,
   * копия "AA-901227 corrections" без записей Cal ID, вход техника A в отдельной сессии.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareRemovedCalIdCase(originalPath: string): Promise<void> {
    await this.prepareUploadCase(originalPath);
    const original = this.originalFile;
    if (!original) throw new Error('Исходный файл блока не сохранён');
    await test.step(`Запомнить копию файла без записей Cal ID [CalId=${data.calId}]`, () => {
      const text = original.content.toString('utf8');
      this.removedRecords = text.match(data.calIdRecordPattern)?.length ?? 0;
      this.newFile = {
        name: `${createRunName(data.newFileBaseName)}${extname(original.name)}`,
        content: Buffer.from(text.replace(data.calIdRecordPattern, ''), 'utf8'),
      };
    });
    await this.logInTechnician();
  }

  /**
   * Открывает отдельную сессию техника A, выполняет вход и выбирает портал TECHNICIAN.
   */
  async logInTechnician(): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Браузер теста недоступен для отдельной сессии техника A');
    const { baseUrl, email, password } = data.technicianCredentials;
    this.technicianContext = await browser.newContext({ baseURL: baseUrl });
    const page = await this.technicianContext.newPage();
    this.technicianPageValue = page;
    await test.step(`Открыть форму входа [учётная_запись=${data.technicianAccountName}]`, async () => {
      await page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа техника в портал [путь=${data.routes.portal}]`, async () => {
      await page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(page);
    await this.click(page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Читает активную конфигурацию блока и проверяет, что в ней нет записей Cal ID (условие шага 3,
   * не пункт Expected results: опция проверяется только для Cal ID, которого нет в конфигурации).
   */
  async checkCalIdAbsentInConfiguration(): Promise<void> {
    const configuration =
      await test.step(`Прочитать активную конфигурацию блока [api=${data.api.configuration}]`, async () => {
        const url = new URL(data.api.configuration, data.technicianCredentials.baseUrl).href;
        const response = await this.page.request.get(url, { timeout: data.loginTimeoutMs });
        if (!response.ok()) throw new Error(`Конфигурация не прочитана: ${response.status()}`);
        return response.text();
      });
    await this.checkPatternAbsent(
      configuration,
      data.calIdPresencePattern,
      `активная конфигурация блока без Cal ID ${data.calId}`,
    );
  }

  /**
   * Шаг 3: в сессии техника A открывает страницу профиля и вкладку "BINARIES & CONFIGURATIONS"
   * с блоками калибровочных файлов.
   */
  async openTechnicianProfile(): Promise<void> {
    const page = this.technicianPage;
    const profileId = data.profileId;
    const path = `${data.routes.calIdProfiles}${profileId}/info`;
    await test.step(`Открыть страницу профиля [профиль=${data.profileName}, путь=${path}]`, async () => {
      await page.goto(path, { timeout: data.loginTimeoutMs });
    });
    await this.checkTitle(page, new RegExp(`^${data.profileName} - `));
    await this.click(page.locator('a.tab').filter({ hasText: data.binariesTabName }));
    await this.checkUrl(page, /\/files$/);
    await this.waitFor(this.getCalibrationBlock(data.calibrationBlocks[0] ?? '').first());
  }

  /**
   * Cleanup: закрывает сессию техника A.
   */
  async closeTechnicianSession(): Promise<void> {
    await this.technicianContext?.close();
    this.technicianContext = undefined;
    this.technicianPageValue = undefined;
  }

  /**
   * Сценарий AA-901227-001: после загрузки копии файла без Cal ID F_SUPERDUTY_1112_67LCA и "Submit" на странице
   * профиля техника A "AAT-REAL ECMTCM 1" есть опция включения и выключения "Perform file corrections".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCorrectionsOption({
    fileCorrectionsRemovedCalIdPage: page,
    expectedResult,
  }: FileCorrectionsRemovedCalIdFixtures): Promise<void> {
    const newFile = page.newFile;
    if (!newFile) throw new Error('Копия файла конфигурации не подготовлена');
    const [ecmBlock = '', tcmBlock = ''] = data.calibrationBlocks;
    // Шаг 1: загрузка файла "AA-901227 corrections" (без Cal ID) в блоке.
    await page.selectConfigurationFile(newFile);
    // Шаг 2: "Submit".
    await page.submitConfigurationFile(newFile);
    // Перед шагом 3: Cal ID нет в активной конфигурации блока.
    await page.checkCalIdAbsentInConfiguration();
    // Шаг 3: страница профиля в сессии техника A.
    await page.openTechnicianProfile();
    // 3.1: в каждом блоке калибровочного файла есть опция "Perform file corrections" — подпись и доступный
    // переключатель (включение и выключение).
    await page.checkText(
      page.getCorrectionsItem(ecmBlock).locator('app-pair-key'),
      data.optionLabel,
      data.expected.option,
    );
    await page.checkEditable(page.getCorrectionsSwitch(ecmBlock), {}, data.expected.option);
    await page.checkText(
      page.getCorrectionsItem(tcmBlock).locator('app-pair-key'),
      data.optionLabel,
      data.expected.option,
    );
    await page.checkEditable(page.getCorrectionsSwitch(tcmBlock), {}, expectedResult);
  }
}
