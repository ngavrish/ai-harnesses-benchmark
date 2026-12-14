import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { APPS_SIDE_PANEL as data } from '../testdata/appsSidePanel.js';
import { WebPageObject } from './WebPageObject.js';

type AppsSidePanelFixtures = Parameters<
  Parameters<typeof import('../testdata/appsSidePanelFixtures.js').test>[2]
>[0];

/** Запись версии из ответа списка вкладки "APPS". */
type AppsListRecord = {
  id: number;
  versionNumber: { versionName: string; versionCode: number };
  privateComments: string | null;
  releaseNotes: string | null;
};

/** Ответ списка версий вкладки "APPS". */
type AppsListBody = { countTotal: number; records: AppsListRecord[] };

/** Пара "ключ — значение" боковой панели. */
type PanelPair = { key: string; keyVisible: boolean; value: string; visible: boolean };

/** Заголовок раздела боковой панели: найден ли по тексту DOM и виден ли. */
type SectionTitle = { present: boolean; visible: boolean };

/** Прочитанное содержимое боковой панели версии. */
type PanelContent = {
  header: string;
  version: PanelPair;
  releaseDate: PanelPair;
  privateCommentsTitle: SectionTitle;
  releaseNotesTitle: SectionTitle;
  privateComments: { value: string; visible: boolean };
  releaseNotes: { value: string; visible: boolean };
};

/**
 * Собирает номер версии так, как он показан в столбце названия.
 * @param record Запись версии из ответа API.
 * @returns Номер версии вида "1.15.14.482".
 */
function formatVersion({ versionNumber }: AppsListRecord): string {
  return `${versionNumber.versionName}.${versionNumber.versionCode}`;
}

/**
 * Проверяет, что ответ — первая порция списка версий "APPS".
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

/** Вкладка "APPS" раздела "EZ LYNK Display" > "Software Versions" с боковой панелью версии. */
export class AppsSidePanelPage extends WebPageObject {
  /** Запись выбранной версии из ответа списка. */
  private record: AppsListRecord | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит выбранное приложение в выпадающем списке вкладки.
   * @returns Локатор текущего значения списка приложений.
   */
  get applicationDropdown(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-match .content');
  }

  /**
   * Находит строку версии кейса в списке.
   * @returns Локатор строки версии.
   */
  get versionRow(): Locator {
    const name = data.version.replaceAll('.', '\\.');
    return this.page
      .locator('app-table-body app-table-body-row')
      .filter({ has: this.page.locator('.name', { hasText: new RegExp(`^\\s*${name}\\s*$`) }) });
  }

  /**
   * Находит боковую панель версии (экземпляр с полем версии).
   * @returns Локатор панели.
   */
  get sidePanel(): Locator {
    return this.page.locator('app-table-view-details').filter({
      has: this.page.locator(`app-pair-content[test-id$="${data.testIdSuffixes.version}"]`),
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
   * Открывает вкладку "APPS", ждёт первую порцию списка и запоминает запись версии кейса.
   */
  async openAppsTab(): Promise<void> {
    const { baseUrl } = data.credentials;
    const list = this.page.waitForResponse(isFirstListPage, { timeout: data.loginTimeoutMs });
    list.catch(() => undefined);
    await test.step(`Открыть вкладку APPS [путь=${data.routes.apps}]`, async () => {
      await this.page.goto(new URL(data.routes.apps, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await test.step(`Дождаться списка версий [api=${data.api.list}]`, async () => {
      const response = await list;
      if (!response.ok()) throw new Error(`Список версий не загрузился: ${response.status()}`);
      const body = (await response.json()) as AppsListBody;
      const versions = body.records.map(formatVersion);
      this.record = body.records.find((record) => formatVersion(record) === data.version);
      await this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-table-body app-table-body-row .name')]
            .map((element) => element.textContent?.trim())
            .join(',') === expected.join(','),
        versions,
        { timeout: data.loginTimeoutMs },
      );
    });
    await this.checkText(this.applicationDropdown, data.applicationName);
  }

  /**
   * Выполняет Preconditions: вход администратором в новом контексте браузера и вкладка "APPS"
   * приложения "EZ LYNK ELD" с версией кейса в списке.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAppsTab();
    if (!this.record) {
      throw new Error(
        `Preconditions: версии ${data.version} нет в первой порции списка "${data.applicationName}"`,
      );
    }
    if (!normalizeText(this.record.privateComments) || !normalizeText(this.record.releaseNotes)) {
      throw new Error(
        `Preconditions: у версии ${data.version} пустые "Private comments" или "Release notes"`,
      );
    }
    await this.waitFor(this.versionRow);
  }

  /**
   * Шаг 1: выбирает версию в списке и ждёт боковую панель.
   * Клик сразу после загрузки списка иногда теряется, поэтому он повторяется до появления панели;
   * уже выбранную строку повторно не нажимает, чтобы не снять выбор.
   */
  async selectVersion(): Promise<void> {
    const versionValue = this.locatePair(data.testIdSuffixes.version).locator('app-pair-content');
    await test.step(`Выбрать версию приложения [версия=${data.version}]`, () =>
      expect(async () => {
        const rowClasses = ((await this.versionRow.getAttribute('class')) ?? '').split(/\s+/);
        if (!rowClasses.includes('selected')) await this.versionRow.click();
        await expect(versionValue).toHaveText(data.version, { timeout: data.rowClickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
    await this.checkClass(this.versionRow, /(^|\s)selected(\s|$)/);
  }

  /**
   * Читает дату релиза выбранной строки по позиции столбца "Release Date".
   * @returns Текст ячейки даты релиза.
   */
  readRowReleaseDate(): Promise<string> {
    return test.step(`Прочитать дату релиза строки [версия=${data.version}, столбец=${data.releaseDateColumn}]`, () =>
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
    return test.step(`Прочитать боковую панель версии [версия=${data.version}]`, async () => {
      return {
        header: ((await this.panelTitles.first().textContent()) ?? '').trim(),
        version: await this.readPair(suffix.version),
        releaseDate: await this.readPair(suffix.releaseDate),
        privateCommentsTitle: await this.readSectionTitle(data.sectionTitles.privateComments),
        releaseNotesTitle: await this.readSectionTitle(data.sectionTitles.releaseNotes),
        privateComments: await this.readTextarea(suffix.privateComments),
        releaseNotes: await this.readTextarea(suffix.releaseNotes),
      };
    });
  }

  /**
   * Сценарий AA-901310-001: боковая панель версии показывает название приложения, версию,
   * "Release date", "Private comments" и "Release notes".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkSidePanel({
    appsSidePanelPage: page,
    expectedResult,
  }: AppsSidePanelFixtures): Promise<void> {
    if (!page.record) throw new Error(`Нет записи API версии ${data.version}`);
    const { pairKeys } = data;
    // Шаг 1: выбрать версию в списке.
    await page.selectVersion();
    const rowReleaseDate = await page.readRowReleaseDate();
    const panel = await page.readPanel();
    // 1.1: в видимом заголовке панели — название выбранного приложения.
    await page.checkVisibility(page.panelTitles.first());
    await page.checkContains(
      panel.header,
      data.applicationName,
      `1.1 Заголовок боковой панели содержит "${data.applicationName}"`,
      data.expected.headerName,
    );
    // 1.2: подписи и значения версии и даты релиза совпадают со строкой списка, разделы
    // "Private comments" и "Release notes" есть и показывают значения записи API.
    await page.checkDeepEqual(
      {
        version: panel.version,
        releaseDate: panel.releaseDate,
        releaseDateIsDate: data.releaseDatePattern.test(panel.releaseDate.value),
        privateCommentsTitle: panel.privateCommentsTitle,
        releaseNotesTitle: panel.releaseNotesTitle,
        privateComments: panel.privateComments,
        releaseNotes: panel.releaseNotes,
      },
      {
        version: { key: pairKeys.version, keyVisible: true, value: data.version, visible: true },
        releaseDate: {
          key: pairKeys.releaseDate,
          keyVisible: true,
          value: rowReleaseDate,
          visible: true,
        },
        releaseDateIsDate: true,
        privateCommentsTitle: { present: true, visible: true },
        releaseNotesTitle: { present: true, visible: true },
        privateComments: { value: normalizeText(page.record.privateComments), visible: true },
        releaseNotes: { value: normalizeText(page.record.releaseNotes), visible: true },
      },
      '1.2 Боковая панель показывает версию, "Release date", "Private comments" и "Release notes"',
      expectedResult,
    );
  }
}
