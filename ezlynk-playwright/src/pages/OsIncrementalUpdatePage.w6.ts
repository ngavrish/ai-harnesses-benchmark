import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { OS_INCREMENTAL_UPDATE as data } from '../testdata/osIncrementalUpdate.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import {
  buildFullUpdateFile,
  buildIncrementalUpdateFiles,
  type UploadFile,
} from '../testdata/osUpdatePackage.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type OsIncrementalUpdateFixtures = Parameters<
  Parameters<typeof import('../testdata/osIncrementalUpdateFixtures.w6.js').test>[2]
>[0];

/** Запись версии ОС из списка вкладки "OPERATING SYSTEM". */
type OsVersionRecord = {
  id: number;
  fullUpdateVersion: string;
  incrementalUpdatesCount: number;
  versionsIncrementalUpdateAppliedTo: string[];
  device: { name: string; id: number } | null;
  privateComments: string | null;
};

/**
 * Формирует шаблон полного текста элемента без учёта пробелов по краям.
 * @param pattern Шаблон содержимого.
 * @returns Регулярное выражение для toHaveText.
 */
function formatTrimmedPattern(pattern: string): RegExp {
  return new RegExp(`^\\s*${pattern}\\s*$`);
}

/**
 * Формирует шаблон значения "Incremental updates" боковой панели: "—" без обновлений
 * или "N (v1, v2, …)".
 * @param count Количество incremental updates.
 * @returns Регулярное выражение для toHaveText.
 */
function formatCountPattern(count: number): RegExp {
  return formatTrimmedPattern(
    count === 0 ? data.labels.noIncrementalUpdates : `${count} \\([^)]*\\)`,
  );
}

/** Вкладка "OPERATING SYSTEM" с тестовой версией ОС и окном "Edit incremental updates". */
export class OsIncrementalUpdatePage extends WebPageObject {
  /** Номер сборки тестовой версии ОС (v2). */
  readonly version: number;

  /** Номер сборки v1, к которой применяется добавляемый incremental update. */
  readonly applyTo: number;

  /** Зафиксированное исходное значение "Incremental updates" тестовой версии. */
  private initialCount: number | undefined;

  /** Был ли отправлен запрос создания тестовой версии — тогда её удаляет Cleanup. */
  private versionRequested = false;

  /** Идентификатор тестовой версии из ответа списка, который приложение запросило после создания. */
  protected versionId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей администратора и выбирает номера сборок.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
    const { min, size } = data.buildNumberRange;
    this.version = min + Math.floor(Math.random() * size);
    this.applyTo = this.version - data.applyToOffset;
  }

  /**
   * Возвращает "Private comments" тестовой версии ОС с меткой прогона кейса.
   * @returns Комментарий, по которому Cleanup узнаёт версию этого прогона.
   */
  protected get versionComment(): string {
    return data.versionComment;
  }

  /**
   * Находит строку тестовой версии ОС в списке.
   * @returns Локатор строки версии.
   */
  get versionRow(): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator('.name', { hasText: formatTrimmedPattern(String(this.version)) }),
    });
  }

  /**
   * Находит ячейку столбца "Incremental Updates" в строке тестовой версии.
   * @returns Локатор ячейки.
   */
  get rowIncrementalCell(): Locator {
    return this.versionRow.locator('app-table-body-cell').nth(2);
  }

  /**
   * Находит боковую панель выбранной версии ОС.
   * @returns Локатор панели "OS update info".
   */
  get sidePanel(): Locator {
    return this.page.locator('app-table-view-details').filter({
      has: this.page.locator('app-pair-content[test-id$="_full-update"]'),
    });
  }

  /**
   * Находит значение "Full update" боковой панели — номер выбранной версии ОС.
   * @returns Локатор значения "Full update".
   */
  get fullUpdateValue(): Locator {
    return this.sidePanel.locator('app-pair-content[test-id$="_full-update"]');
  }

  /**
   * Находит поле "Incremental updates" боковой панели.
   * @returns Локатор пары "ключ — значение".
   */
  get incrementalPair(): Locator {
    return this.sidePanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-content[test-id$="_incremental-updates"]') });
  }

  /**
   * Находит окно мастера "Add update" или окно "Edit incremental updates".
   * @returns Локатор открытого модального окна.
   */
  get modal(): Locator {
    return this.page.locator('app-modal');
  }

  /**
   * Находит заголовок текущего шага открытого модального окна.
   * @returns Локатор заголовка.
   */
  get modalTitle(): Locator {
    // Мастер держит в DOM заголовки всех шагов; текущий шаг — единственный видимый.
    return this.modal.locator('app-modal-title .title:visible');
  }

  /**
   * Находит видимую кнопку подвала модального окна по подписи.
   * @param label Подпись кнопки.
   * @returns Локатор кнопки текущего шага.
   */
  locateModalButton(label: string): Locator {
    return this.modal.locator('app-modal-footer app-button:visible', {
      hasText: formatTrimmedPattern(label),
    });
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Подключает ожидание успешного ответа API до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param path Путь или шаблон пути запроса.
   * @returns Ожидание ответа; ошибка без await не всплывает как необработанная.
   */
  trackResponse(method: string, path: string | RegExp): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const { pathname } = new URL(response.url());
        return (
          response.request().method() === method &&
          (typeof path === 'string' ? pathname === path : path.test(pathname)) &&
          response.ok()
        );
      },
      { timeout: data.loginTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Находит тестовую версию ОС в ответе списка.
   * @param records Записи списка версий ОС.
   * @returns Запись тестовой версии или undefined, если её нет.
   */
  findVersionRecord(records: OsVersionRecord[]): OsVersionRecord | undefined {
    return records.find(
      ({ fullUpdateVersion, device }) =>
        fullUpdateVersion === String(this.version) && device?.name === data.deviceName,
    );
  }

  /**
   * Читает записи списка версий ОС из ответа.
   * @param response Ответ GET списка версий ОС.
   * @returns Записи списка.
   */
  async readListResponse(response: Pick<Response, 'json'>): Promise<OsVersionRecord[]> {
    const body = (await response.json()) as { records?: OsVersionRecord[] };
    if (!Array.isArray(body.records))
      throw new Error(`Неожиданный ответ списка версий ОС: ${JSON.stringify(body)}`);
    return body.records;
  }

  /**
   * Открывает вкладку "OPERATING SYSTEM" раздела "Software Versions".
   * @returns Записи списка версий ОС из ответа вкладки.
   */
  async openOsTab(): Promise<OsVersionRecord[]> {
    const { baseUrl } = data.adminCredentials;
    // Ожидание ставится после смены документа: иначе его перехватит ответ списка, который прежняя
    // страница запросила сама (например, после удаления), а его тело навигация уже сбросила.
    await test.step(`Открыть вкладку OPERATING SYSTEM [путь=${data.routes.os}]`, () =>
      this.page.goto(new URL(data.routes.os, baseUrl).href, {
        timeout: data.loginTimeoutMs,
        waitUntil: 'commit',
      }));
    const list = this.trackResponse('GET', data.api.list);
    const records = await this.readListResponse(await list);
    await this.checkText(
      this.page.locator('app-table-filter-dropdown app-dropdown-match .content'),
      data.deviceName,
    );
    await this.waitFor(this.page.locator('app-table-body app-table-body-row').first());
    return records;
  }

  /**
   * Переводит мастер "Add update" на следующий шаг кнопкой "Next" или "Confirm".
   * Кнопка нажимается только на исходном шаге, поэтому потерянный клик повторяется,
   * а лишний переход через шаг невозможен.
   * @param label Подпись кнопки текущего шага.
   * @param from Заголовок текущего шага.
   * @param to Заголовок следующего шага.
   */
  async submitWizardStep(label: string, from: RegExp, to: RegExp): Promise<void> {
    await test.step(`Нажать кнопку мастера Add update [кнопка=${label}, шаг=${to.source}]`, () =>
      expect(async () => {
        const title = (await this.modalTitle.textContent()) ?? '';
        if (from.test(title)) await this.locateModalButton(label).click();
        await expect(this.modalTitle).toHaveText(to, { timeout: data.rowClickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
  }

  /**
   * Preconditions: создаёт тестовую версию ОС мастером "Add update" из полного комплекта
   * (update.zip, ota_info.xml, info.ini) и дожидается её появления в списке.
   * @returns Запись созданной версии.
   */
  async createTestVersion(): Promise<OsVersionRecord> {
    const file = buildFullUpdateFile(this.version, data.deviceName);
    const { upload, notes, confirm } = data.wizardSteps;
    await this.click(this.page.locator('app-ezlynk-display-firmware-version-create-button'));
    await this.checkText(this.modalTitle, upload);
    const parsed = this.trackResponse('POST', data.api.parseArchive);
    await this.selectFile(
      this.modal.locator('app-ezlynk-display-firmware-version-file-upload input[type="file"]'),
      file,
    );
    await parsed;
    await this.submitWizardStep('Next', upload, notes);
    await this.fill(
      this.modal.locator('textarea[name="privateComments"]:visible'),
      this.versionComment,
    );
    await this.submitWizardStep('Next', notes, confirm);
    await this.checkTextContains(
      this.modal.locator('app-modal-body:visible'),
      String(this.version),
    );
    const created = this.trackResponse('POST', data.api.list);
    const list = this.trackResponse('GET', data.api.list);
    this.versionRequested = true;
    await this.click(this.locateModalButton('Confirm'));
    await created;
    // Список после создания приложение запрашивает само; запись версии читается из его ответа.
    const record = this.findVersionRecord(await this.readListResponse(await list));
    await this.waitFor(this.modal, 'hidden');
    if (!record) throw new Error(`Тестовая версия ОС ${this.version} не появилась в списке`);
    this.versionId = record.id;
    if (record.privateComments !== this.versionComment)
      throw new Error(`Тестовая версия ОС ${this.version} создана без метки прогона`);
    await this.waitFor(this.versionRow);
    return record;
  }

  /**
   * Выбирает файл в поле загрузки.
   * @param input Поле выбора файла.
   * @param file Имя, тип и содержимое файла.
   */
  async selectFile(input: Locator, file: UploadFile): Promise<void> {
    await test.step(`Выбрать файл для загрузки [файл=${file.name}]`, () =>
      input.setInputFiles(file));
  }

  /**
   * Открывает вкладку "OPERATING SYSTEM" и убеждается, что номера сборки тестовой версии в списке
   * ещё нет: ни в ответе списка, который запросило приложение, ни среди строк на экране.
   */
  async checkVersionFree(): Promise<void> {
    const records = await this.openOsTab();
    if (this.findVersionRecord(records) || (await this.versionRow.count()) > 0)
      throw new Error(`Версия ОС ${this.version} уже есть на стенде — номер сборки занят`);
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "OPERATING SYSTEM", тестовая версия ОС
   * создана, исходное значение "Incremental updates" зафиксировано.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.checkVersionFree();
    const record = await this.createTestVersion();
    this.initialCount = record.incrementalUpdatesCount;
    await test.step(`Запомнить исходное значение Incremental updates [версия=${this.version}, значение=${this.initialCount}]`, async () =>
      undefined);
  }

  /**
   * Шаг 1: нажимает строку тестовой версии ОС и ждёт её боковую панель.
   * Клик сразу после загрузки списка иногда теряется, поэтому он повторяется до появления панели;
   * уже выбранную строку повторно не нажимает, чтобы не снять выбор.
   */
  async selectVersion(): Promise<void> {
    await test.step(`Выбрать версию ОС [версия=${this.version}]`, () =>
      expect(async () => {
        const rowClasses = ((await this.versionRow.getAttribute('class')) ?? '').split(/\s+/);
        if (!rowClasses.includes('selected')) await this.versionRow.click();
        await expect(this.fullUpdateValue).toHaveText(formatTrimmedPattern(String(this.version)), {
          timeout: data.rowClickTimeoutMs,
        });
      }).toPass({ timeout: data.loginTimeoutMs }));
  }

  /**
   * Шаг 2: открывает контекстное меню строки тестовой версии и выбирает "Edit incremental updates".
   */
  async openIncrementalUpdatesEditor(): Promise<void> {
    const menu = this.versionRow.locator('app-ezlynk-display-firmware-context-menu');
    await this.hover(this.versionRow);
    await this.click(menu.locator('.dropdown-icon'));
    const loaded = this.trackResponse('GET', data.api.incrementalUpdates);
    await this.click(
      menu.locator('app-context-menu-item', { hasText: data.labels.contextMenuItem }),
    );
    await loaded;
    await this.checkText(this.modalTitle, data.labels.contextMenuItem);
  }

  /**
   * Шаг 3: нажимает "Add incremental update", загружает файлы комплекта и нажимает "Done".
   * @returns Запись тестовой версии из ответа списка, который приложение запросило после сохранения.
   */
  async addIncrementalUpdate(): Promise<OsVersionRecord | undefined> {
    const files = buildIncrementalUpdateFiles(this.applyTo, this.version);
    const sections = this.modal.locator('app-accordion');
    const sectionsBefore =
      await test.step(`Прочитать количество incremental updates в окне [версия=${this.version}]`, () =>
        sections.count());
    await this.click(
      this.modal.locator('app-button-icon', { hasText: data.labels.addIncrementalUpdate }),
    );
    await this.checkElementCount(sections, sectionsBefore + 1);
    const section = sections.last();
    const uploaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).hostname.endsWith('.blob.core.windows.net') &&
        response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    uploaded.catch(() => undefined);
    await this.selectFile(
      section.locator('app-ezlynk-display-firmware-version-file-upload input[type="file"]'),
      files.update,
    );
    await uploaded;
    const parsed = this.trackResponse('POST', data.api.updateInfo);
    await this.selectFile(
      section.locator('app-ezlynk-display-firmware-details-file-upload input[type="file"]'),
      files.details,
    );
    await parsed;
    await this.checkAttribute(
      section.locator('app-ezlynk-display-firmware-version-file-upload app-truncate-text-middle'),
      'title',
      files.update.name,
    );
    await this.checkAttribute(
      section.locator('app-ezlynk-display-firmware-details-file-upload app-truncate-text-middle'),
      'title',
      files.details.name,
    );
    const saved = this.trackResponse('POST', data.api.incrementalUpdates);
    const list = this.trackResponse('GET', data.api.list);
    await this.click(this.modal.locator('app-modal-footer app-button[test-id$="_submit"]'));
    await saved;
    const records = await this.readListResponse(await list);
    await this.waitFor(this.modal, 'hidden');
    return this.findVersionRecord(records);
  }

  /**
   * Открывает вкладку "OPERATING SYSTEM" заново и читает тестовую версию из ответа списка,
   * который запросило приложение.
   * @returns Запись тестовой версии или undefined, если её нет в списке.
   */
  async readListedRecord(): Promise<OsVersionRecord | undefined> {
    return this.findVersionRecord(await this.openOsTab());
  }

  /**
   * Удаляет свою тестовую версию ОС по id значком корзины на боковой панели и подтверждает
   * удаление. Вкладка "OPERATING SYSTEM" уже открыта, строка версии есть в списке.
   * @param id Идентификатор версии, созданной этим прогоном.
   */
  async deleteVersionFromPanel(id: number): Promise<void> {
    await this.selectVersion();
    await this.click(this.sidePanel.locator('app-button-icon[test-id$="_delete"]'));
    const confirm = this.page.locator('app-delete-modal');
    await this.checkTextContains(confirm, String(this.version));
    const deleted = this.trackResponse('DELETE', new RegExp(`${data.api.list}/${id}$`, 'i'));
    await this.click(confirm.locator('app-button', { hasText: formatTrimmedPattern('Delete') }));
    await deleted;
  }

  /**
   * Удаляет свою тестовую версию ОС по id через UI. После сбоя вкладка открывается заново, и
   * удаление повторяется, пока версия этого прогона остаётся в списке.
   * @param id Идентификатор версии, созданной этим прогоном.
   */
  async deleteOwnVersionById(id: number): Promise<void> {
    for (let attempt = 1; attempt <= data.deleteAttempts; attempt += 1) {
      try {
        await this.deleteVersionFromPanel(id);
        return;
      } catch (error) {
        if (attempt === data.deleteAttempts) throw error;
        const record = await this.readListedRecord();
        if (record?.id !== id) return;
      }
    }
  }

  /**
   * Cleanup: удаляет тестовую версию ОС этого прогона вместе с incremental update значком корзины
   * на боковой панели и по заново открытой вкладке проверяет, что версии больше нет.
   */
  async removeTestVersion(): Promise<void> {
    if (!this.versionRequested) return;
    const record = await this.readListedRecord();
    // Удаляется только версия этого прогона: её id и метка прогона в "Private comments".
    const isOwn =
      record !== undefined &&
      (this.versionId === undefined || record.id === this.versionId) &&
      isRunName(record.privateComments ?? '');
    if (record && isOwn) await this.deleteOwnVersionById(record.id);
    const left = await this.readListedRecord();
    await this.checkDeepEqual(
      { listed: left !== undefined, rows: await this.versionRow.count() },
      { listed: false, rows: 0 },
      `Тестовая версия ОС ${this.version} после Cleanup`,
    );
  }

  /**
   * Сценарий AA-901326-001: добавление incremental update к тестовой версии ОС увеличивает
   * значение "Incremental updates" ровно на 1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkIncrementalUpdateAdded({
    osIncrementalUpdatePage: page,
    expectedResult,
  }: OsIncrementalUpdateFixtures): Promise<void> {
    if (page.initialCount === undefined)
      throw new Error('Исходное значение "Incremental updates" не зафиксировано');
    const expectedCount = page.initialCount + 1;
    // Шаг 1: нажать строку тестовой версии ОС.
    await page.selectVersion();
    // 1.1: открыта боковая панель тестовой версии с полем "Incremental updates".
    await page.checkText(
      page.incrementalPair.locator('app-pair-key'),
      formatTrimmedPattern(data.labels.incrementalUpdatesKey),
      data.expected.panelOpened,
    );
    // Исходное значение на панели совпадает с зафиксированным в Preconditions.
    await page.checkText(
      page.incrementalPair.locator('app-pair-content'),
      formatCountPattern(page.initialCount),
    );
    // Шаг 2: контекстное меню строки → "Edit incremental updates".
    await page.openIncrementalUpdatesEditor();
    // Шаг 3: "Add incremental update", файлы комплекта, "Done".
    const saved = await page.addIncrementalUpdate();
    // 3.1: incremental update добавлен к тестовой версии — в поле указана сборка v1.
    await page.checkTextContains(
      page.incrementalPair.locator('app-pair-content'),
      `(${page.applyTo})`,
      data.expected.updateAdded,
    );
    await page.checkContains(
      saved?.versionsIncrementalUpdateAppliedTo ?? [],
      String(page.applyTo),
      'Сборки, к которым применяются incremental updates тестовой версии',
      data.expected.updateSaved,
    );
    // Шаг 4 и 4.1: значение "Incremental updates" больше исходного ровно на 1.
    await page.checkText(
      page.rowIncrementalCell,
      formatTrimmedPattern(String(expectedCount)),
      data.expected.countIncreasedInList,
    );
    await page.checkText(
      page.incrementalPair.locator('app-pair-content'),
      formatCountPattern(expectedCount),
      expectedResult,
    );
  }
}
