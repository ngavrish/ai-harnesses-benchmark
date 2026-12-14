import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { OS_SIDE_PANEL as data } from '../testdata/osSidePanel.js';
import { WebPageObject } from './WebPageObject.js';

type OsSidePanelFixtures = Parameters<
  Parameters<typeof import('../testdata/osSidePanelFixtures.js').test>[2]
>[0];

/** Запись версии ОС из ответа списка вкладки "OPERATING SYSTEM". */
type OsListRecord = {
  id: number;
  fullUpdateVersion: string;
  releaseDate: string;
  incrementalUpdatesCount: number;
  versionsIncrementalUpdateAppliedTo: string[] | null;
  device: { name: string; id: number } | null;
  buildType: string | null;
  privateComments: string | null;
  releaseNotes: string | null;
};

/** Ответ списка версий вкладки "OPERATING SYSTEM". */
type OsListBody = { countTotal: number; records: OsListRecord[] };

/** Пара "ключ — значение" боковой панели. */
type PanelPair = { key: string; keyVisible: boolean; value: string; visible: boolean };

/** Заголовок раздела боковой панели: найден ли по тексту DOM и виден ли. */
type SectionTitle = { present: boolean; visible: boolean };

/** Прочитанное содержимое боковой панели версии ОС. */
type PanelContent = {
  fullUpdate: PanelPair;
  releaseDate: PanelPair;
  device: PanelPair;
  incrementalUpdates: PanelPair;
  buildType: PanelPair;
  privateCommentsTitle: SectionTitle;
  releaseNotesTitle: SectionTitle;
  privateComments: { value: string; visible: boolean };
  releaseNotes: { value: string; visible: boolean };
};

/**
 * Проверяет, что ответ — первая порция списка версий ОС.
 * @param response Ответ браузера.
 * @returns true для успешного GET первой порции списка.
 */
function isFirstListPage(response: Response): boolean {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname === data.api.list &&
    (url.searchParams.get('skip') ?? '0') === '0'
  );
}

/**
 * Приводит многострочный текст к виду для сравнения: переводы строк CRLF заменяются на LF,
 * крайние пробелы убираются.
 * @param text Текст из API или со страницы.
 * @returns Нормализованный текст.
 */
function normalizeText(text: string | null): string {
  return (text ?? '').replaceAll('\r\n', '\n').trim();
}

/**
 * Собирает значение "Incremental updates" так, как его показывает панель.
 * @param record Запись версии ОС из ответа API.
 * @returns Строка вида "3 (1770658399, 1774347947, 1779459722)".
 */
function formatIncrementalUpdates(record: OsListRecord): string {
  const versions = record.versionsIncrementalUpdateAppliedTo ?? [];
  return `${record.incrementalUpdatesCount} (${versions.join(', ')})`;
}

/**
 * Проверяет, подходит ли запись под данные кейса: сборка Userdebug с инкрементальными
 * обновлениями и непустыми "Private comments" и "Release notes".
 * @param record Запись версии ОС из ответа API.
 * @returns true для подходящей записи.
 */
function checkCaseRecord(record: OsListRecord): boolean {
  return (
    record.device?.name === data.deviceName &&
    record.buildType === data.buildType &&
    record.incrementalUpdatesCount > 0 &&
    (record.versionsIncrementalUpdateAppliedTo ?? []).length > 0 &&
    normalizeText(record.privateComments) !== '' &&
    normalizeText(record.releaseNotes) !== ''
  );
}

/** Вкладка "OPERATING SYSTEM" раздела "EZ LYNK Display" > "Software Versions" с боковой панелью версии ОС. */
export class OsSidePanelPage extends WebPageObject {
  /** Запись выбранной версии ОС из ответа списка. */
  private record: OsListRecord | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит выбранное устройство в выпадающем списке вкладки.
   * @returns Локатор текущего значения списка устройств.
   */
  get deviceDropdown(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-match .content');
  }

  /**
   * Находит активную вкладку раздела "Software Versions".
   * @returns Локатор активной вкладки.
   */
  get activeTab(): Locator {
    return this.page.locator('app-routed-tabs-group a.tab.active');
  }

  /**
   * Возвращает номер выбранной версии ОС.
   * @returns Значение "Full update" записи кейса.
   */
  get version(): string {
    if (!this.record) throw new Error('Версия ОС кейса ещё не выбрана из ответа API');
    return this.record.fullUpdateVersion;
  }

  /**
   * Находит строку версии ОС кейса в списке.
   * @returns Локатор строки версии.
   */
  get versionRow(): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator('.name', { hasText: new RegExp(`^\\s*${this.version}\\s*$`) }),
    });
  }

  /**
   * Находит боковую панель версии ОС (экземпляр с полем "Full update").
   * @returns Локатор панели.
   */
  get sidePanel(): Locator {
    return this.page.locator('app-table-view-details').filter({
      has: this.page.locator(`app-pair-content[test-id$="${data.testIdSuffixes.fullUpdate}"]`),
    });
  }

  /**
   * Находит заголовки боковой панели (первый — заголовок панели, остальные — разделы).
   * @returns Локатор заголовков.
   */
  get panelTitles(): Locator {
    return this.sidePanel.locator('app-panel-header .title');
  }

  /**
   * Находит пару "ключ — значение" боковой панели по суффиксу test-id значения.
   * @param testIdSuffix Суффикс test-id элемента значения.
   * @returns Локатор пары.
   */
  locatePair(testIdSuffix: string): Locator {
    return this.sidePanel
      .locator('app-pair')
      .filter({ has: this.page.locator(`app-pair-content[test-id$="${testIdSuffix}"]`) });
  }

  /**
   * Находит отображаемое значение текстового поля боковой панели.
   * @param testIdSuffix Суффикс test-id поля "Private comments" или "Release notes".
   * @returns Локатор текста поля.
   */
  locateTextareaValue(testIdSuffix: string): Locator {
    return this.sidePanel
      .locator(`app-textarea[test-id$="${testIdSuffix}"]`)
      .locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Открывает вкладку "OPERATING SYSTEM", ждёт первую порцию списка, сверяет строки с ответом API
   * и запоминает первую запись Userdebug с инкрементальными обновлениями и непустыми заметками.
   */
  async openOsTab(): Promise<void> {
    const { baseUrl } = data.credentials;
    const list = this.page.waitForResponse(isFirstListPage, { timeout: data.loginTimeoutMs });
    list.catch(() => undefined);
    await test.step(`Открыть вкладку OPERATING SYSTEM [путь=${data.routes.os}]`, async () => {
      await this.page.goto(new URL(data.routes.os, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await test.step(`Дождаться списка версий ОС [api=${data.api.list}]`, async () => {
      const response = await list;
      if (!response.ok()) throw new Error(`Список версий ОС не загрузился: ${response.status()}`);
      const body = (await response.json()) as OsListBody;
      const versions = body.records.map(({ fullUpdateVersion }) => fullUpdateVersion);
      this.record = body.records.find(checkCaseRecord);
      await this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-table-body app-table-body-row .name')]
            .map((element) => element.textContent?.trim())
            .join(',') === expected.join(','),
        versions,
        { timeout: data.loginTimeoutMs },
      );
    });
    // Заглавные буквы подписи вкладки задаёт CSS, в DOM — "Operating system".
    await this.checkText(this.activeTab, new RegExp(`^\\s*${data.osTabTitle}\\s*$`, 'iu'));
    await this.checkText(this.deviceDropdown, data.deviceName);
  }

  /**
   * Выполняет Preconditions: вход администратором в новом контексте браузера и вкладка
   * "OPERATING SYSTEM" устройства "bengal" с версией ОС Userdebug в списке.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openOsTab();
    if (!this.record) {
      throw new Error(
        `Preconditions: у устройства "${data.deviceName}" в первой порции списка нет версии ОС ${data.buildType} с инкрементальными обновлениями и непустыми "Private comments" и "Release notes"`,
      );
    }
    await this.waitFor(this.versionRow);
  }

  /**
   * Шаг 1: выбирает версию ОС в списке и ждёт боковую панель.
   * Клик сразу после загрузки списка иногда теряется, поэтому он повторяется до появления панели;
   * уже выбранную строку повторно не нажимает, чтобы не снять выбор.
   */
  async selectVersion(): Promise<void> {
    const value = this.locatePair(data.testIdSuffixes.fullUpdate).locator('app-pair-content');
    await test.step(`Выбрать версию ОС [версия=${this.version}]`, () =>
      expect(async () => {
        const rowClasses = ((await this.versionRow.getAttribute('class')) ?? '').split(/\s+/);
        if (!rowClasses.includes('selected')) await this.versionRow.click();
        await expect(value).toHaveText(this.version, { timeout: data.rowClickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
    await this.checkClass(this.versionRow, /(^|\s)selected(\s|$)/);
  }

  /**
   * Читает дату релиза выбранной строки по позиции столбца "Release Date".
   * @returns Текст ячейки даты релиза.
   */
  readRowReleaseDate(): Promise<string> {
    return test.step(`Прочитать дату релиза строки [версия=${this.version}, столбец=${data.releaseDateColumn}]`, () =>
      this.versionRow.evaluate((row, column) => {
        const headers = [
          ...document.querySelectorAll('app-table-header-row app-table-header-cell'),
        ].map((cell) => cell.querySelector('.cell-name')?.textContent?.trim() ?? '');
        const index = headers.indexOf(column);
        if (index < 0) throw new Error(`Нет столбца "${column}": ${headers.join(', ')}`);
        const cells = [...row.querySelectorAll('app-table-body-cell')];
        return (cells[index] as HTMLElement | undefined)?.innerText.trim() ?? '';
      }, data.releaseDateColumn));
  }

  /**
   * Читает подпись, значение и видимость пары "ключ — значение" боковой панели.
   * @param testIdSuffix Суффикс test-id элемента значения.
   * @returns Прочитанная пара.
   */
  async readPair(testIdSuffix: string): Promise<PanelPair> {
    const pair = this.locatePair(testIdSuffix);
    // Панель уже отрисована (selectVersion дождался "Full update"): отсутствующее поле
    // возвращается пустым, чтобы расхождение показал assert пункта, а не таймаут чтения.
    if ((await pair.count()) === 0)
      return { key: '', keyVisible: false, value: '', visible: false };
    const key = pair.locator('app-pair-key');
    const value = pair.locator('app-pair-content');
    return {
      key: (await key.innerText()).trim(),
      keyVisible: await key.isVisible(),
      value: (await value.innerText()).trim(),
      visible: await value.isVisible(),
    };
  }

  /**
   * Читает значение и видимость текстового поля боковой панели.
   * @param testIdSuffix Суффикс test-id поля.
   * @returns Нормализованный текст поля и его видимость.
   */
  async readTextarea(testIdSuffix: string): Promise<{ value: string; visible: boolean }> {
    const value = this.locateTextareaValue(testIdSuffix);
    if ((await value.count()) === 0) return { value: '', visible: false };
    return { value: normalizeText(await value.innerText()), visible: await value.isVisible() };
  }

  /**
   * Читает наличие и видимость заголовка раздела боковой панели.
   * Заголовки выводятся заглавными через CSS: innerText вернул бы "PRIVATE COMMENTS",
   * поэтому заголовок ищется по тексту DOM (textContent).
   * @param title Ожидаемый текст заголовка раздела.
   * @returns Найден ли заголовок и виден ли он.
   */
  async readSectionTitle(title: string): Promise<SectionTitle> {
    const texts = (await this.panelTitles.allTextContents()).map((text) => text.trim());
    const index = texts.indexOf(title);
    return {
      present: index >= 0,
      visible: index >= 0 && (await this.panelTitles.nth(index).isVisible()),
    };
  }

  /**
   * Читает заголовок, пары и текстовые поля открытой боковой панели.
   * @returns Содержимое панели.
   */
  readPanel(): Promise<PanelContent> {
    const { testIdSuffixes: suffix } = data;
    return test.step(`Прочитать боковую панель версии ОС [версия=${this.version}]`, async () => {
      return {
        fullUpdate: await this.readPair(suffix.fullUpdate),
        releaseDate: await this.readPair(suffix.releaseDate),
        device: await this.readPair(suffix.device),
        incrementalUpdates: await this.readPair(suffix.incrementalUpdates),
        buildType: await this.readPair(suffix.buildType),
        privateCommentsTitle: await this.readSectionTitle(data.sectionTitles.privateComments),
        releaseNotesTitle: await this.readSectionTitle(data.sectionTitles.releaseNotes),
        privateComments: await this.readTextarea(suffix.privateComments),
        releaseNotes: await this.readTextarea(suffix.releaseNotes),
      };
    });
  }

  /**
   * Сценарий AA-901321-001: боковая панель версии ОС Userdebug показывает "Full update",
   * "Release date", "Device", "Incremental updates", "Private comments", "Release notes"
   * и "Build type".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkSidePanel({
    osSidePanelPage: page,
    expectedResult,
  }: OsSidePanelFixtures): Promise<void> {
    const record = page.record;
    if (!record) throw new Error('Нет записи API версии ОС кейса');
    const { pairKeys } = data;
    // Шаг 1: выбрать версию ОС в списке.
    await page.selectVersion();
    const rowReleaseDate = await page.readRowReleaseDate();
    const panel = await page.readPanel();
    // 1.1: панель показывает "Full update", "Release date", "Device",
    // "Incremental updates" со значениями строки и записи API, разделы "Private comments" и
    // "Release notes" видны и показывают тексты записи API.
    await page.checkDeepEqual(
      {
        fullUpdate: panel.fullUpdate,
        releaseDate: panel.releaseDate,
        releaseDateIsDate: data.releaseDatePattern.test(panel.releaseDate.value),
        device: panel.device,
        incrementalUpdates: panel.incrementalUpdates,
        privateCommentsTitle: panel.privateCommentsTitle,
        releaseNotesTitle: panel.releaseNotesTitle,
        privateComments: panel.privateComments,
        releaseNotes: panel.releaseNotes,
      },
      {
        fullUpdate: {
          key: pairKeys.fullUpdate,
          keyVisible: true,
          value: record.fullUpdateVersion,
          visible: true,
        },
        releaseDate: {
          key: pairKeys.releaseDate,
          keyVisible: true,
          value: rowReleaseDate,
          visible: true,
        },
        releaseDateIsDate: true,
        device: { key: pairKeys.device, keyVisible: true, value: data.deviceName, visible: true },
        incrementalUpdates: {
          key: pairKeys.incrementalUpdates,
          keyVisible: true,
          value: formatIncrementalUpdates(record),
          visible: true,
        },
        privateCommentsTitle: { present: true, visible: true },
        releaseNotesTitle: { present: true, visible: true },
        privateComments: { value: normalizeText(record.privateComments), visible: true },
        releaseNotes: { value: normalizeText(record.releaseNotes), visible: true },
      },
      '1.1 Боковая панель показывает "Full update", "Release date", "Device", "Incremental updates", "Private comments" и "Release notes"',
      data.expected.panelFields,
    );
    // 1.2: для сборки Userdebug видна пара "Build type" со значением "Userdebug".
    await page.checkDeepEqual(
      panel.buildType,
      { key: pairKeys.buildType, keyVisible: true, value: data.buildType, visible: true },
      '1.2 Боковая панель версии ОС Userdebug показывает "Build type"',
      expectedResult,
    );
  }
}
