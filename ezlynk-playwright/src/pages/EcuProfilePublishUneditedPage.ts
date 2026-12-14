import { test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PUBLISH_UNEDITED as data } from '../testdata/ecuProfilePublishUnedited.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type PublishUneditedFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublishUneditedFixtures.js').test>[2]
>[0];

type ProfileFolder = keyof typeof data.api.lists;

type FolderListBody = {
  profiles?: Array<{ id: number; name: string }>;
};

type MapConfigsWindow = { aa900764MapConfigs?: Promise<boolean> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Корень Cal ID F_SUPERDUTY_1112_67LCA на вкладке DRAFT, визард "Publish" draft-профиля и скачивание ECM-файла
 * опубликованного профиля; подготовка draft-профиля из F1112C67E.bin через "+ New" (кейс AA-900764-001).
 */
export class EcuProfilePublishUneditedPage extends EcuProfileBinaryDownloadPage {
  /** Скачанный в Preconditions оригинал F1112C67E.bin профиля "AAT-REAL ECM only". */
  private originalFile: Download | undefined;

  /** Идентификатор draft-профиля кейса. */
  private draftId: number | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private signedIn = false;

  /**
   * Возвращает идентификатор draft-профиля кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.draftId === undefined) throw new Error('Draft-профиль кейса не создан');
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
   * (проверка пароля и передача 3 МБ на стенде бывают дольше 15 с).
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
   * Читает полный список корня Cal ID через API стенда в сессии техника (таблица грузит по 15 строк).
   * @param folder Вкладка раздела ECU Profiles.
   * @returns Тело ответа списка папки.
   */
  async readFullList(folder: ProfileFolder): Promise<FolderListBody> {
    const path = `${data.api.lists[folder]}?${data.api.listQuery}`;
    return test.step(`Прочитать полный список папки [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список папки: HTTP ${response.status}`);
        return (await response.json()) as FolderListBody;
      }, path));
  }

  /**
   * Ставит ожидание порции списка корня DRAFT, которую таблица запрашивает с заданным смещением.
   * @param isFirst Первая порция (skip=0) или догрузка при прокрутке (skip>0).
   * @param timeout Сколько ждать порции.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startDraftPortionWait(isFirst: boolean, timeout?: number): () => Promise<Response> {
    const apiPath = data.api.lists.draft;
    return this.startSlowResponseWait(
      `${apiPath} [первая=${isFirst}]`,
      (response) => {
        const url = new URL(response.url());
        const isFirstPortion = Number(url.searchParams.get('skip') ?? '0') === 0;
        return (
          response.request().method() === 'GET' &&
          url.pathname === apiPath &&
          !url.searchParams.has('folderId') &&
          isFirstPortion === isFirst &&
          response.ok()
        );
      },
      timeout,
    );
  }

  /**
   * Читает число строк (папки и профили) в порции списка.
   * @param response Ответ списка папки.
   * @returns Число строк порции.
   */
  async readPortionSize(response: Response): Promise<number> {
    const body = (await response.json()) as FolderListBody & { folders?: unknown[] };
    return (body.profiles ?? []).length + (body.folders ?? []).length;
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и дожидается первой порции его списка.
   * @returns Число строк первой порции.
   */
  async openDraftRoot(): Promise<number> {
    const listed = this.startDraftPortionWait(true);
    await this.openRoute(data.routes.draftRoot);
    const size = await this.readPortionSize(await listed());
    await this.waitFor(this.newButton);
    return size;
  }

  /**
   * Догружает таблицу текущей папки прокруткой, пока не появится строка профиля кейса: после каждой
   * прокрутки ждёт ответ следующей порции списка; неполная порция — конец списка.
   * @param firstPortionSize Число строк первой порции.
   * @returns Строка профиля отрисована.
   */
  async scrollToCaseRow(firstPortionSize: number): Promise<boolean> {
    let portionSize = firstPortionSize;
    for (let load = 0; load < data.maxListPortions; load += 1) {
      if ((await this.caseRow.count()) > 0) return true;
      if (portionSize < data.listPortionSize) break;
      const rendered = await this.tableRows.count();
      const nextPortion = this.startDraftPortionWait(false, data.listPortionTimeoutMs);
      await this.hover(this.tableRows.last());
      await this.scrollToBottom(this.page.locator('html'));
      try {
        portionSize = await this.readPortionSize(await nextPortion());
      } catch {
        break;
      }
      await test.step(`Дождаться отрисовки порции [строк=${rendered + portionSize}]`, () =>
        this.tableRows
          .nth(rendered + portionSize - 1)
          .waitFor({ state: 'attached', timeout: data.listPortionTimeoutMs })
          .catch(() => undefined));
    }
    return (await this.caseRow.count()) > 0;
  }

  /**
   * Открывает корень DRAFT и находит строку профиля кейса; чужие прогоны сдвигают страницы таблицы,
   * поэтому при пропуске строки страница перезагружается.
   */
  async openDraftRootWithCaseRow(): Promise<void> {
    for (let attempt = 1; attempt <= data.rowSearchReloads; attempt += 1) {
      if (await this.scrollToCaseRow(await this.openDraftRoot())) break;
    }
    await this.waitFor(this.caseRow);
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
   * Скачивает оригинал F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECM only".
   */
  async saveOriginalFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const { profiles = [] } = await this.readFullList('public');
    const source = profiles.find((profile) => profile.name === data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    this.originalFile = await this.saveProfileEcmFile('public', source.id);
    const original = await this.readFileBytes(this.originalFile);
    await this.checkEqual(original.length, data.ecmFileSize, 'размер оригинала F1112C67E.bin');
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
   * Подключает в странице ожидание загрузки конфигураций карт Cal ID:
   * шаг 1 визарда игнорирует "Next", пока тело ответа myEcuMapConfigs не прочитано.
   */
  async trackMapConfigs(): Promise<void> {
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate((path) => {
        (window as MapConfigsWindow).aa900764MapConfigs = new Promise<boolean>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntries().some((entry) => entry.name.includes(path))) {
              observer.disconnect();
              resolve(true);
            }
          }).observe({ type: 'resource', buffered: true });
        });
      }, data.api.mapConfigs));
  }

  /**
   * Дожидается, пока страница прочитает тело ответа myEcuMapConfigs.
   */
  async waitForMapConfigs(): Promise<void> {
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate(() => (window as MapConfigsWindow).aa900764MapConfigs));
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
   * Выбирает скачанный оригинал в диалоге выбора файла и дожидается проверки файла стендом.
   */
  async selectOriginalFile(): Promise<void> {
    if (!this.originalFile) throw new Error('Оригинал F1112C67E.bin не скачан');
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
   * Создаёт draft-профиль кейса на вкладке DRAFT: "+ New" → "Create ECU Profile" → имя → ECM-файл, OEM "No" →
   * "No configuration" → детали по умолчанию → "DRAFT PROFILE" без "Open in Editor" → "Create".
   */
  async createDraftProfile(): Promise<void> {
    await this.openDraftRoot();
    await this.trackMapConfigs();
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
    // Стенд не пускает дальше шага 4 без выбора "No configuration" (подготовка, не проверка).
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
   * Удаляет профиль через 3dot → "Delete" на вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(folder: ProfileFolder, id: number): Promise<void> {
    const root = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    await this.openRoute(`${root}/profile/${id}/info`);
    await this.click(this.page.locator('app-ecu-profile-context-menu .dropdown-icon'));
    await this.click(
      this.page
        .locator('app-ecu-profile-context-menu app-context-menu-item')
        .filter({ hasText: formatExactText(data.options.delete) }),
    );
    const deleted = this.startApiWait('DELETE', data.api.deleteItems, data.deleteTimeoutMs);
    const modalButton = this.page
      .locator('app-delete-ecu-item-modal app-button')
      .filter({ hasText: formatExactText(data.buttons.delete) });
    await this.click(modalButton);
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили кейса этого прогона и повтора из корня Cal ID на вкладках PUBLIC и DRAFT.
   */
  async deleteRunProfiles(): Promise<void> {
    if (!this.signedIn) return;
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.readFullList(folder);
      const own = profiles.filter(
        (profile) => profile.name === data.profileName && isRunName(profile.name),
      );
      for (const profile of own) await this.deleteProfileFromInfo(folder, profile.id);
    }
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
   * Публикует профиль кейса без редактирования: 3dot строки → "Publish" → "Next" → "Publish".
   */
  async publishCaseProfile(): Promise<void> {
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
   * Выполняет Preconditions: вход техником A, уборка остатков прогона, скачивание F1112C67E.bin,
   * draft-профиль через "+ New" и открытый корень Cal ID на вкладке DRAFT со строкой профиля.
   */
  async preparePublishUneditedCase(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.deleteRunProfiles();
    await this.saveOriginalFile();
    await this.createDraftProfile();
    await this.openDraftRootWithCaseRow();
  }

  /**
   * Выполняет Cleanup: удаление профиля прогона (3dot → "Delete" → "Delete") и скачанных файлов.
   */
  async cleanUpPublishUneditedCase(): Promise<void> {
    await cleanUpAll([() => this.deleteRunProfiles(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900764-001: публикация неотредактированного draft-профиля, скачивание его ECM-файла и
   * побайтовое сравнение с оригиналом F1112C67E.bin.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublishedFileUnchanged({
    publishUneditedPage: page,
    expectedResult,
  }: PublishUneditedFixtures): Promise<void> {
    if (!page.originalFile) throw new Error('Оригинал F1112C67E.bin не скачан');

    // Шаг 1: 3dot строки профиля → "Publish" → "Next" → "Publish".
    await page.publishCaseProfile();

    // Шаг 2: ECM-файл опубликованного профиля с вкладки "BINARIES & CONFIGURATIONS".
    const published = await page.saveProfileEcmFile('public', page.caseId);
    const originalBytes = await page.readFileBytes(page.originalFile);
    const publishedBytes = await page.readFileBytes(published);

    // 2.1: оригинальный и опубликованный файлы не отличаются (побайтовое сравнение).
    await page.checkEqual(
      publishedBytes.equals(originalBytes),
      true,
      `побайтовое совпадение файлов (${publishedBytes.length} и ${originalBytes.length} байт)`,
      expectedResult,
    );
  }
}
