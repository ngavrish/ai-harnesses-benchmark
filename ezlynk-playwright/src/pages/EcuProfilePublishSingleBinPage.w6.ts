import { expect, test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PUBLISH_SINGLE_BIN as data } from '../testdata/ecuProfilePublishSingleBin.w6.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w6-1.js';

type PublishSingleBinFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublishSingleBinFixtures.w6.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

type MapConfigsWindow = { aa900469MapConfigs?: Promise<boolean> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Корень Cal ID R672350BCA на вкладках DRAFT/PUBLIC, визард "Publish" draft-профиля и окно "To drafts";
 * подготовка draft-профиля только с ECM-файлом через "Add ECU Profile" (кейс AA-900469-001).
 */
export class EcuProfilePublishSingleBinPage extends EcuProfileBinaryDownloadPage {
  /** Скачанный ECM-файл R672350BCA.bin профиля "AAT-REAL RAM 4MB". */
  private ecmFile: Download | undefined;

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
   * Находит кнопку "+ New" страницы папки (признак загруженной таблицы).
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит элементы хлебных крошек страницы.
   * @returns Локатор элементов хлебных крошек.
   */
  get breadcrumbItems(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item');
  }

  /**
   * Находит последний элемент хлебных крошек.
   * @returns Локатор последней крошки.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID таблицы PUBLIC.
   * @returns Локатор кнопки.
   */
  get addProfileButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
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
   * Находит все шаги визарда "Publish" (для проверки его закрытия).
   * @returns Локатор шагов визарда.
   */
  get publishWizard(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step');
  }

  /**
   * Находит заголовок видимого шага визарда "Publish".
   * @returns Локатор заголовка шага.
   */
  get publishTitle(): Locator {
    return this.publishStep.locator('app-modal-title .title');
  }

  /**
   * Находит папки дерева шага "1. Select folder to publish".
   * @returns Локатор элементов дерева.
   */
  get publishTreeItems(): Locator {
    return this.publishStep.locator('app-tree .item');
  }

  /**
   * Находит корневую папку Cal ID в дереве визарда "Publish".
   * @returns Локатор элемента дерева.
   */
  get publishRootItem(): Locator {
    return this.publishTreeItems.filter({
      has: this.page.locator(`.item-name[title="${data.calId}"]`),
    });
  }

  /**
   * Находит раздел шага "2. Confirm publishing" по заголовку.
   * @param title Заголовок раздела ("PROFILE NAME", "Binary Files").
   * @returns Локатор раздела.
   */
  getConfirmSection(title: RegExp): Locator {
    return this.publishStep.locator('.confirm-publishing > div').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: title }),
    });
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
   * Находит содержимое окна "SELECT A DRAFT FOLDER".
   * @returns Локатор содержимого окна.
   */
  get draftFolderModal(): Locator {
    return this.page.locator('app-move-to-draft-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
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
   * (проверка пароля на стенде бывает дольше 15 с).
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
   * Находит строку профиля в таблице текущей папки по точному имени.
   * @param name Имя профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Догружает порции списка папки прокруткой колёсиком, как пользователь, пока строка не появится
   * в DOM или пока не показаны все записи папки.
   * @param row Строка списка или элемент внутри неё.
   * @param readTotal Число записей папки из ответа порции, который запросило приложение.
   */
  async scrollToListRow(
    row: Locator,
    readTotal: () => number | undefined = () => undefined,
  ): Promise<void> {
    const rows = this.tableRows;
    await rows
      .first()
      .waitFor({ timeout: data.listPortionTimeoutMs })
      .catch(() => undefined);
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      const total = readTotal();
      if (shown === 0 || (total !== undefined && shown >= total)) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await rows.last().scrollIntoViewIfNeeded();
          await rows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает корень Cal ID на вкладке PUBLIC или DRAFT с сортировкой по имени по убыванию и догружает
   * порции до строки профиля; если строки нет (оборванная порция), открывает папку заново.
   * @param folder Вкладка раздела ECU Profiles.
   * @param row Строка профиля.
   * @param attempts Сколько раз открывать папку.
   * @returns true, если строка отрисована.
   */
  async openFolderAtRow(
    folder: ProfileFolder,
    row: Locator,
    attempts: number = data.folderOpenAttempts,
  ): Promise<boolean> {
    const route = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    const link = row.locator('.profile-name-link');
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      let total: number | undefined;
      /**
       * Запоминает число записей папки из ответа порции, который запросило приложение.
       * @param response Ответ страницы.
       */
      const collectTotal = (response: Response) => {
        if (!data.api.listPattern.test(new URL(response.url()).pathname) || !response.ok()) return;
        response.json().then(
          (body: { countTotal?: unknown }) => {
            if (typeof body.countTotal === 'number') total = body.countTotal;
          },
          () => undefined,
        );
      };
      this.page.on('response', collectTotal);
      try {
        await this.openRoute(`${route}${data.folderSortQuery}`);
        await this.waitFor(this.newButton);
        await this.scrollToListRow(link, () => total);
      } finally {
        this.page.off('response', collectTotal);
      }
      if ((await link.count()) > 0) return true;
    }
    return false;
  }

  /**
   * Читает id профиля из test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const match = /^ecu_profile_id_(\d+)$/.exec(testId);
    if (!match) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return Number(match[1]);
  }

  /**
   * Открывает 3dot-меню строки профиля кейса в таблице текущей папки.
   */
  async openCaseRowMenu(): Promise<void> {
    await this.hover(this.caseRow);
    await this.click(this.caseRow.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Скачивает ECM-файл R672350BCA.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL RAM 4MB".
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    const isFound = await this.openFolderAtRow('public', sourceRow);
    if (!isFound) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    const sourceId = await this.readRowProfileId(sourceRow);
    await this.openRoute(`${data.routes.publicRoot}/profile/${sourceId}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    this.ecmFile = await this.confirmDownload(data.api.passwordSecret);
    await this.checkPattern(
      this.ecmFile.suggestedFilename(),
      new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Подключает в странице ожидание загрузки конфигураций карт Cal ID:
   * шаг 1 визарда игнорирует "Next", пока тело ответа myEcuMapConfigs не прочитано.
   */
  async trackMapConfigs(): Promise<void> {
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate((path) => {
        (window as MapConfigsWindow).aa900469MapConfigs = new Promise<boolean>((resolve) => {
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
      this.page.evaluate(() => (window as MapConfigsWindow).aa900469MapConfigs));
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
   * Выбирает скачанный ECM-файл в диалоге выбора файла и дожидается проверки файла стендом.
   */
  async selectEcmFile(): Promise<void> {
    if (!this.ecmFile) throw new Error('ECM-файл не скачан');
    const buffer = await readFile(await this.ecmFile.path());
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
   * Создаёт draft-профиль кейса только с ECM-файлом: "Add ECU Profile" в таблице PUBLIC → имя → ECM-файл,
   * OEM "No" → "No configuration" → детали по умолчанию → "DRAFT PROFILE" без "Open in Editor" → "Create".
   */
  async createDraftProfile(): Promise<void> {
    const tableListed = this.startApiWait('GET', data.api.publicTable);
    await this.openRoute(data.routes.publicTable);
    await tableListed();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitForMapConfigs();
    await this.submitCreationStep(data.buttons.next, data.creationTitles.name);
    const nameInput = this.creationStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.submitCreationStep(data.buttons.next, data.creationTitles.upload);
    await this.selectEcmFile();
    await this.click(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.submitCreationStep(data.buttons.next, data.creationTitles.configuration);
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
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const root of [data.routes.publicRoot, data.routes.draftRoot]) {
      await this.openRoute(`${root}/profile/${id}/info`);
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.apiTimeoutMs }).then(() => true),
        this.page.waitForURL(/\/wp\/notFound/, { timeout: data.apiTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(
        this.page
          .locator('app-ecu-profile-context-menu app-context-menu-item')
          .filter({ hasText: formatExactText(data.options.delete) }),
      );
      const deleted = this.startApiWait('DELETE', data.api.deleteItems, data.deleteTimeoutMs);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.buttons.delete));
      const response = await deleted();
      await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
      return;
    }
  }

  /**
   * Удаляет draft-профиль, созданный этим прогоном (по его id).
   */
  async deleteCaseProfile(): Promise<void> {
    if (!this.signedIn || this.draftId === undefined) return;
    await this.deleteOwnProfileById(this.draftId);
  }

  /**
   * Cleanup кейса: если профиль опубликован, возвращает его в черновики — 3dot → "To drafts" → "Confirm"
   * при выбранной корневой папке Cal ID.
   */
  async restoreProfileToDrafts(): Promise<void> {
    if (!this.signedIn || this.draftId === undefined) return;
    const isPublic = await this.openFolderAtRow('public', this.caseRow, 1);
    if (!isPublic) return;
    await this.openCaseRowMenu();
    await this.click(this.getMenuItem(data.options.toDrafts));
    await this.waitFor(this.draftFolderModal.locator('app-tree .item.root.selected'));
    const returned = this.startApiWait('POST', data.api.buildReturnToDraft(this.caseId));
    await this.click(this.getModalButton('app-move-to-draft-modal', data.buttons.confirm));
    const response = await returned();
    await this.checkEqual(response.ok(), true, 'перевод профиля в Draft принят стендом');
    await this.waitFor(this.page.locator('app-move-to-draft-modal'), 'detached');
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
   * Выполняет Preconditions: вход техником A, скачивание R672350BCA.bin,
   * draft-профиль только с ECM-файлом и открытый корень Cal ID на вкладке DRAFT.
   */
  async preparePublishSingleBinCase(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.saveEcmFile();
    await this.createDraftProfile();
    await this.openFolderAtRow('draft', this.caseRow);
    await this.waitFor(this.caseRow);
  }

  /**
   * Выполняет Cleanup: "To drafts" для опубликованного профиля, удаление профиля этого прогона по id и скачанного файла.
   */
  async cleanUpPublishSingleBinCase(): Promise<void> {
    await cleanUpAll([
      () => this.restoreProfileToDrafts(),
      () => this.deleteCaseProfile(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900469-001: 3dot draft-профиля → "Publish" → "Next" → "Publish"; профиль уходит из корня
   * DRAFT в корень того же Cal ID на PUBLIC с плашкой "ECM" без "TCM".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublishSingleBinDraft({
    publishSingleBinPage: page,
    expectedResult,
  }: PublishSingleBinFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка 3dot в строке draft-профиля.
    await page.openCaseRowMenu();
    await page.checkVisibility(page.getMenuItem(data.options.publish), expected.dropdown);

    // Шаг 2: опция "Publish"; в дереве только корень Cal ID, выбранный галочкой.
    await page.click(page.getMenuItem(data.options.publish));
    await page.checkText(page.publishTitle, data.publishTitles.selectFolder, expected.selectFolder);
    await page.checkElementCount(page.publishTreeItems, 1, expected.selectFolder);
    await page.checkClass(page.publishRootItem, /\bselected\b/, expected.selectFolder);
    await page.checkClass(page.publishRootItem, /\broot\b/, expected.selectFolder);
    await page.checkVisibility(
      page.publishRootItem.locator('.item-state img[src*="blue-tick"]'),
      expected.selectFolder,
    );

    // Шаг 3: "Next" на шаге "1. Select folder to publish".
    await page.click(page.getPublishButton(data.buttons.next));
    const nextClickedAt = await page.page.evaluate(() => performance.now());
    await page.checkText(page.publishTitle, data.publishTitles.confirm, expected.confirmStep);

    // 3.2: нередактируемое "PROFILE NAME" с именем draft-профиля.
    const nameSection = page.getConfirmSection(data.profileNameBlock);
    await page.checkText(
      nameSection.locator('.ecu-profile-name'),
      formatExactText(data.profileName),
      expected.profileName,
    );
    await page.checkElementCount(
      nameSection.locator('input, textarea, select, [contenteditable="true"]'),
      0,
      expected.profileName,
    );

    // 3.3: в "Binary Files" только включённый неизменяемый чекбокс "ECM file".
    const filesSection = page.getConfirmSection(data.binaryFilesBlock);
    const checkboxes = filesSection.locator('app-check-box');
    await page.checkElementCount(checkboxes, 1, expected.binaryFiles);
    await page.checkText(checkboxes.first(), data.ecmCheckboxLabel, expected.binaryFiles);
    const ecmInput = checkboxes.first().locator('input[type="checkbox"]');
    await page.checkCheckbox(ecmInput, {}, expected.binaryFiles);
    await page.checkAttribute(ecmInput, 'disabled', /.*/, {}, expected.binaryFiles);

    // Шаг 4: "Publish" на шаге "2. Confirm publishing".
    await page.waitFor(ecmInput, 'attached');
    await page.waitForButtonClickDelay(nextClickedAt);
    const publishPath = data.api.buildPublish(page.caseId);
    const published = page.startApiWait('POST', publishPath);
    await page.submitPublish(publishPath);
    const response = await published();
    await page.checkEqual(
      response.ok(),
      true,
      'публикация профиля принята стендом',
      expected.wizardClosed,
    );
    await page.checkElementCount(page.publishWizard, 0, expected.wizardClosed);

    // 4.2: профиля нет в корне DRAFT, он есть в корне того же Cal ID на PUBLIC.
    await test.step(`Дождаться ухода строки из корня DRAFT [id=${page.caseId}]`, () =>
      page.caseRow.waitFor({ state: 'detached', timeout: data.apiTimeoutMs }));
    await page.checkElementCount(page.caseRow, 0, expected.moved);
    // После перезагрузки корня DRAFT строки профиля нет и при догрузке всех порций.
    await page.openFolderAtRow('draft', page.caseRow, 1);
    await page.checkText(page.breadcrumbItems.first(), data.draftRootBreadcrumb, expected.moved);
    await page.checkText(page.breadcrumbLast, formatExactText(data.calId), expected.moved);
    await page.checkElementCount(page.caseRow, 0, expected.moved);
    await page.openFolderAtRow('public', page.caseRow);
    await page.checkElementCount(page.breadcrumbItems, 2, expected.moved);
    await page.checkText(page.breadcrumbItems.first(), data.publicRootBreadcrumb, expected.moved);
    await page.checkText(page.breadcrumbLast, formatExactText(data.calId), expected.moved);
    await page.checkText(
      page.caseRow.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expected.moved,
    );

    // 4.3: под именем опубликованного профиля плашка "ECM", плашки "TCM" нет.
    const badges = page.caseRow.locator('.badges-container app-badge');
    await page.checkElementCount(badges.filter({ hasText: data.tcmBadge }), 0, expected.badges);
    await page.checkText(badges.filter({ hasText: data.ecmBadge }), data.ecmBadge, expectedResult);
  }
}
