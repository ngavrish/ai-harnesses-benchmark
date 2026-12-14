import { test, type Download, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PUBLISH_LARGE_FILE as data } from '../testdata/ecuProfilePublishLargeFile.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type PublishLargeFileFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublishLargeFileFixtures.w7.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Корень Cal ID R672350BCA на вкладке DRAFT: создание draft-профиля из файла больше 4 MB через "+ New",
 * визард "Publish" и скачивание ECM-файла опубликованного профиля (кейс AA-900765-001).
 * Тест работает только через UI: строки ищутся прокруткой своей папки, id профиля — из ответа стенда на
 * "Create", отправленного самим приложением; уборка удаляет по id только профиль этого прогона.
 */
export class EcuProfilePublishLargeFilePage extends EcuProfileBinaryDownloadPage {
  /** Скачанный в Preconditions оригинал R672350BCA.bin профиля "AAT-REAL RAM 4MB". */
  private originalFile: Download | undefined;

  /** Идентификатор профиля кейса. */
  private draftId: number | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private signedIn = false;

  /** Ожидание конфигураций карт Cal ID: шаг 1 визарда игнорирует "Next", пока приложение их не прочитало. */
  private mapConfigsLoaded: (() => Promise<Response>) | undefined;

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.draftId === undefined) throw new Error('Профиль кейса не создан');
    return this.draftId;
  }

  /**
   * Находит строку профиля кейса в таблице текущей папки.
   * @returns Локатор строки таблицы.
   */
  get caseRow(): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${this.draftId ?? 0}"]`);
  }

  /**
   * Находит отрисованные строки таблицы папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку общего профиля "AAT-REAL RAM 4MB" по имени в таблице текущей папки.
   * @returns Локатор строки таблицы.
   */
  get sourceRow(): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.sourceProfileName),
      }),
    });
  }

  /**
   * Находит кнопку "+ New" страницы папки.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get creationStep(): Locator {
    return this.page.locator(
      'app-create-ecu-profile-wizard-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит блок загрузки "ECM BINARY FILE" шага 3 визарда создания.
   * @returns Локатор блока загрузки.
   */
  get ecmUploadBlock(): Locator {
    return this.creationStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.ecmUploadBlock }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?" блока ECM.
   * @returns Локатор переключателя.
   */
  get oemNoRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemNo });
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда "Publish".
   * @returns Локатор заголовка шага.
   */
  get publishTitle(): Locator {
    return this.publishStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда "Publish" по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит ссылку "Download" блока "ECM CALIBRATION FILE" вкладки "BINARIES & CONFIGURATIONS".
   * @returns Локатор ссылки скачивания.
   */
  get ecmBlockDownloadLink(): Locator {
    return this.page
      .locator('app-panel-body')
      .filter({
        has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
      })
      .locator('.download-link');
  }

  /**
   * Ожидает HTTP-ответ с увеличенным тайм-аутом, подключая слушатель сразу.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number = data.apiTimeoutMs,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${description}]`, () => pending);
  }

  /**
   * Ставит ожидание ответа API заданного метода и пути до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param path Точный путь API.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string, timeout?: number): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      timeout,
    );
  }

  /**
   * Нажимает "Confirm" окна скачивания и дожидается проверки пароля и начала скачивания
   * (передача 4 MB на стенде бывает дольше 15 с).
   * @param secretPath Путь API проверки пароля.
   * @param downloadTimeoutMs Сколько ждать проверки пароля и начала скачивания.
   * @returns Скачивание, начатое после подтверждения.
   */
  override async confirmDownload(
    secretPath: string,
    downloadTimeoutMs: number = data.fileTransferTimeoutMs,
  ): Promise<Download> {
    const pendingDownload = this.page.waitForEvent('download', { timeout: downloadTimeoutMs });
    pendingDownload.catch(() => undefined);
    const confirmed = this.startSlowResponseWait(
      secretPath,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === secretPath &&
        response.ok(),
      downloadTimeoutMs,
    );
    await this.click(this.modalConfirmButton);
    await confirmed();
    const download =
      await test.step(`Дождаться скачивания ECM-файла [файл=${data.ecmFileName}]`, () =>
        pendingDownload);
    this.downloads.push(download);
    return download;
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и дожидается списка, который запросило само приложение.
   */
  async openDraftRoot(): Promise<void> {
    // Конфигурации карт приложение может запросить уже при открытии папки: ожидание подключается заранее.
    this.mapConfigsLoaded = this.startSlowResponseWait(
      data.api.mapConfigs,
      (response) => new URL(response.url()).pathname === data.api.mapConfigs,
      data.fileTransferTimeoutMs,
    );
    const listed = this.startApiWait('GET', data.api.draftList);
    await this.openRoute(data.routes.draftRoot);
    const response = await listed();
    await this.checkEqual(response.ok(), true, 'список корня DRAFT получен приложением');
    await this.waitFor(this.newButton);
  }

  /**
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.tableRows;
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает корень Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: ProfileFolder, row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    for (let attempt = 1; attempt <= data.rowSearchReloads; attempt += 1) {
      await this.openRoute(`${route}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в корне ${data.calId} (${folder}): ${row}`);
  }

  /**
   * Читает id профиля из атрибута test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
  }

  /**
   * Открывает 3dot-меню строки профиля кейса в таблице текущей папки.
   */
  async openCaseRowMenu(): Promise<void> {
    await this.hover(this.caseRow);
    await this.click(this.caseRow.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Скачивает ECM-файл кнопкой "Download" блока "ECM CALIBRATION FILE" вкладки "BINARIES & CONFIGURATIONS"
   * с подтверждением паролем {{TEST_PASSWORD}}.
   * @param folder Вкладка, где лежит профиль.
   * @param id Идентификатор профиля.
   * @returns Скачанный файл.
   */
  async saveProfileEcmFile(folder: ProfileFolder, id: number): Promise<Download> {
    const root = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    await this.openRoute(`${root}/profile/${id}/files`);
    await this.click(this.ecmBlockDownloadLink);
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    const download = await this.confirmDownload(data.api.passwordSecret);
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
    return download;
  }

  /**
   * Скачивает оригинал R672350BCA.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL RAM 4MB".
   */
  async saveOriginalFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openFolderAtRow('public', this.sourceRow);
    await this.checkElementCount(this.sourceRow, 1);
    const sourceId = await this.readRowProfileId(this.sourceRow);
    this.originalFile = await this.saveProfileEcmFile('public', sourceId);
    const original = await this.readFileBytes(this.originalFile);
    await this.checkEqual(original.length, data.ecmFileSize, 'размер оригинала R672350BCA.bin');
  }

  /**
   * Читает содержимое скачанного файла после завершения скачивания.
   * @param download Скачивание.
   * @returns Байты файла.
   */
  async readFileBytes(download: Download): Promise<Buffer> {
    return test.step(`Прочитать скачанный файл [файл=${download.suggestedFilename()}]`, async () =>
      readFile(await download.path()));
  }

  /**
   * Дожидается ответа конфигураций карт Cal ID, который приложение запросило при открытии папки или визарда:
   * шаг 1 визарда игнорирует "Next", пока ответ не получен.
   */
  async waitForMapConfigs(): Promise<void> {
    if (!this.mapConfigsLoaded) throw new Error('Корень DRAFT не открыт');
    const response = await this.mapConfigsLoaded();
    await this.checkEqual(response.ok(), true, 'конфигурации карт Cal ID получены приложением');
  }

  /**
   * Нажимает кнопку видимого шага визарда создания и дожидается следующего шага.
   * @param button Текст кнопки.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitCreationStep(button: string, nextTitle: RegExp): Promise<void> {
    await this.click(
      this.creationStep.locator('app-button').filter({ hasText: formatExactText(button) }),
    );
    await this.checkText(this.creationStep.locator('app-modal-title .title'), nextTitle);
  }

  /**
   * Выбирает скачанный оригинал в диалоге выбора файла блока "ECM BINARY FILE" и дожидается проверки файла.
   */
  async selectOriginalFile(): Promise<void> {
    if (!this.originalFile) throw new Error('Оригинал R672350BCA.bin не скачан');
    const buffer = await this.readFileBytes(this.originalFile);
    const chooser = this.page.waitForEvent('filechooser');
    const validated = this.startApiWait('POST', data.api.validateEcm, data.fileTransferTimeoutMs);
    await this.click(this.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.ecmFileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: data.ecmFileName, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.oemNoRadio);
  }

  /**
   * Создаёт draft-профиль кейса: "+ New" → "Create ECU Profile" → "Next" → имя → "Next" → R672350BCA.bin в
   * "ECM BINARY FILE", OEM "No" → "Next" на шагах 4 и 5 → "DRAFT PROFILE" без "Open in Editor" → "Create".
   */
  async createDraftProfile(): Promise<void> {
    await this.click(this.newButton);
    await this.click(this.getMenuItem(data.newOptions.createProfile));
    await this.checkText(
      this.creationStep.locator('app-modal-title .title'),
      data.creationTitles.vehicles,
    );
    await this.waitForMapConfigs();
    await this.submitCreationStep(data.buttons.next, data.creationTitles.name);
    const nameInput = this.creationStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.submitCreationStep(data.buttons.next, data.creationTitles.upload);
    await this.selectOriginalFile();
    await this.click(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.submitCreationStep(data.buttons.next, data.creationTitles.configuration);
    // Стенд не пускает дальше шага 4 без выбора "No configuration" (подготовка стенда, не проверка).
    const noConfiguration = this.creationStep.locator('[test-id$="_no-config"]');
    await this.checkElementCount(noConfiguration, 1);
    await this.click(noConfiguration);
    await this.checkClass(noConfiguration, /\bcheck\b/);
    await this.submitCreationStep(data.buttons.next, data.creationTitles.details);
    await this.submitCreationStep(data.buttons.next, data.creationTitles.createAs);
    const draftRadio = this.creationStep.locator(
      'app-radio[test-id$="_radio_force-publish_false"]',
    );
    await this.click(draftRadio.locator('label'));
    await this.checkClass(draftRadio.locator('.dot'), /\bchecked\b/);
    const openInEditor = this.creationStep.locator('app-check-box[test-id$="_open-in-editor"]');
    await this.waitFor(openInEditor.locator('.icon'));
    if ((await openInEditor.locator('.icon.checked').count()) > 0) await this.click(openInEditor);
    await this.checkElementCount(openInEditor.locator('.icon.checked'), 0);
    const created = this.startApiWait('POST', data.api.createProfile, data.fileTransferTimeoutMs);
    await this.click(
      this.creationStep.locator('app-button').filter({
        hasText: formatExactText(data.buttons.create),
      }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание draft-профиля принято стендом');
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.createProfile} без id профиля`);
    this.draftId = id;
    await this.checkUrl(this.page, new RegExp(`/list/draft/${data.calId}/profile/${id}/info`));
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * Профиль ищется на вкладках PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param page Страница сессии владельца.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(page: Page, id: number): Promise<void> {
    const menuButton = page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['public', 'draft'] as const) {
      const root = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
      const path = `${root}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        page.goto(new URL(path, page.url()).href, { timeout: data.fileTransferTimeoutMs }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.fileTransferTimeoutMs }).then(() => true),
        page
          .waitForURL(/\/wp\/notFound/, { timeout: data.fileTransferTimeoutMs })
          .then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(
        page
          .locator('app-ecu-profile-context-menu app-context-menu-item')
          .filter({ hasText: formatExactText(data.options.delete) }),
      );
      await this.checkText(
        page.locator('app-delete-ecu-item-modal app-modal-title .title'),
        data.deleteModalTitle,
      );
      const deleted = this.startApiWait('DELETE', data.api.deleteItems, data.deleteTimeoutMs);
      await this.click(
        page
          .locator('app-delete-ecu-item-modal app-button')
          .filter({ hasText: formatExactText(data.buttons.delete) }),
      );
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Удаляет профиль, созданный этим прогоном, по id через UI.
   */
  async deleteCreatedProfile(): Promise<void> {
    if (!this.signedIn || this.page.isClosed() || this.draftId === undefined) return;
    await this.deleteOwnProfileById(this.page, this.draftId);
    this.draftId = undefined;
  }

  /**
   * Нажимает "Publish" на шаге подтверждения и убеждается, что запрос публикации ушёл; клик, который
   * стенд молча отбросил (clickDelay app-button), повторяется.
   * @param publishPath Путь API публикации профиля кейса.
   */
  async submitPublish(publishPath: string): Promise<void> {
    for (let attempt = 1; attempt <= data.publishClickAttempts; attempt += 1) {
      const sent = this.page
        .waitForRequest(
          (request) =>
            request.method() === 'POST' && new URL(request.url()).pathname === publishPath,
          { timeout: data.publishRequestTimeoutMs },
        )
        .then(
          () => true,
          () => false,
        );
      await this.click(this.getPublishButton(data.buttons.publish));
      const isSent = await test.step(`Дождаться запроса публикации [попытка=${attempt}]`, () =>
        sent);
      if (isSent) return;
    }
    throw new Error(
      `Запрос ${publishPath} не отправлен после ${data.publishClickAttempts} нажатий`,
    );
  }

  /**
   * Дожидается задержки app-button после предыдущего клика: Next и Publish визарда — одна кнопка.
   * @param since Время performance.now() страницы сразу после предыдущего клика.
   */
  async waitForButtonClickDelay(since: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: since, ms: data.buttonClickDelayMs },
        { timeout: data.apiTimeoutMs },
      );
    });
  }

  /**
   * Публикует профиль кейса из таблицы DRAFT: 3dot строки → "Publish" → "Next" → "Publish".
   */
  async publishCaseProfile(): Promise<void> {
    await this.openFolderAtRow('draft', this.caseRow);
    await this.openCaseRowMenu();
    await this.click(this.getMenuItem(data.options.publish));
    await this.checkText(this.publishTitle, data.publishTitles.selectFolder);
    await this.click(this.getPublishButton(data.buttons.next));
    const nextClickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(this.publishTitle, data.publishTitles.confirm);
    await this.waitForButtonClickDelay(nextClickedAt);
    const publishPath = data.api.buildPublish(this.caseId);
    const published = this.startApiWait('POST', publishPath);
    await this.submitPublish(publishPath);
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    await this.checkElementCount(this.page.locator('app-move-to-public-modal'), 0);
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание R672350BCA.bin и
   * стартовая страница — корень Cal ID R672350BCA на вкладке DRAFT.
   */
  async preparePublishLargeFileCase(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.saveOriginalFile();
    await this.openDraftRoot();
  }

  /**
   * Выполняет Cleanup: удаление профиля прогона (3dot → "Delete" → "Delete") и скачанных файлов.
   */
  async cleanUpPublishLargeFileCase(): Promise<void> {
    await cleanUpAll([() => this.deleteCreatedProfile(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900765-001: создание draft-профиля из файла больше 4 MB, публикация, скачивание ECM-файла
   * опубликованного профиля и побайтовое сравнение с оригиналом R672350BCA.bin, включая конец файла.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLargeFileIdentical({
    publishLargeFilePage: page,
    expectedResult,
  }: PublishLargeFileFixtures): Promise<void> {
    if (!page.originalFile) throw new Error('Оригинал R672350BCA.bin не скачан');

    // Шаг 1: "+ New" → "Create ECU Profile" … "Create"; затем 3dot → "Publish" → "Next" → "Publish".
    await page.createDraftProfile();
    await page.publishCaseProfile();

    // Шаг 2: ECM-файл профиля с вкладки "BINARIES & CONFIGURATIONS" и побайтовое сравнение с оригиналом.
    const published = await page.saveProfileEcmFile('public', page.caseId);
    const originalBytes = await page.readFileBytes(page.originalFile);
    const publishedBytes = await page.readFileBytes(published);

    // 2.1: размер совпадает с оригиналом (конец файла не обрезан).
    await page.checkEqual(
      publishedBytes.length,
      originalBytes.length,
      '2.1 размер файла после загрузки и публикации',
      expectedResult,
    );
    // 2.1: последние байты файла совпадают с оригиналом (конец файла не затёрт).
    const tailFrom = originalBytes.length - data.tailSize;
    await page.checkEqual(
      publishedBytes.subarray(tailFrom).equals(originalBytes.subarray(tailFrom)),
      true,
      `2.1 последние ${data.tailSize} байт файла совпадают с оригиналом`,
      expectedResult,
    );
    // 2.1: файл целиком совпадает с оригиналом побайтово.
    await page.checkEqual(
      publishedBytes.equals(originalBytes),
      true,
      `2.1 побайтовое совпадение файлов (${publishedBytes.length} и ${originalBytes.length} байт)`,
      expectedResult,
    );
  }
}
