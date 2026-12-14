import { test, type Locator, type Page, type Response } from '@playwright/test';
import { APPS_CURRENT_VERSION as data } from '../testdata/appsCurrentVersion.js';
import { WebPageObject } from './WebPageObject.js';

type AppsCurrentVersionFixtures = Parameters<
  Parameters<typeof import('../testdata/appsCurrentVersionFixtures.js').test>[2]
>[0];

/** Запись версии из ответа списка вкладки "APPS". */
type AppsListRecord = {
  id: number;
  versionNumber: { versionName: string; versionCode: number };
};

/** Ответ списка версий вкладки "APPS". */
type AppsListBody = { countTotal: number; records: AppsListRecord[] };

/** Строка списка: номер версии, текст подписи в ячейке меню и весь видимый текст строки. */
type VersionRow = { version: string; label: string; text: string };

/**
 * Собирает номер версии так, как он показан в столбце названия.
 * @param record Запись версии из ответа API.
 * @returns Номер версии вида "1.15.14.482".
 */
function formatVersion({ versionNumber }: AppsListRecord): string {
  return `${versionNumber.versionName}.${versionNumber.versionCode}`;
}

/**
 * Проверяет, что ответ — страница списка версий "APPS" с заданным смещением.
 * @param response Ответ браузера.
 * @param skip Ожидаемое смещение порции (skip).
 * @returns true для успешного GET списка с этим смещением.
 */
function isListPage(response: Response, skip: number): boolean {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname === data.api.list &&
    (url.searchParams.get('skip') ?? '0') === String(skip)
  );
}

/** Вкладка "APPS" раздела "EZ LYNK Display" > "Software Versions": подпись "Current version". */
export class AppsCurrentVersionPage extends WebPageObject {
  /** Число версий приложения из ответа списка (countTotal; countFiltered у этого API пустое). */
  total = 0;

  /** Все записи версий, полученные порциями списка, в порядке загрузки. */
  readonly records: AppsListRecord[] = [];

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
   * Находит строки версий.
   * @returns Локатор строк списка.
   */
  get versionRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Читает порцию списка из ответа API и сохраняет её записи, которых ещё нет (по id).
   * @param response Ответ списка версий.
   * @returns Записи этой порции.
   */
  async collectRecords(response: Response): Promise<AppsListRecord[]> {
    if (!response.ok()) throw new Error(`Порция списка не загрузилась: ${response.status()}`);
    const body = (await response.json()) as AppsListBody;
    this.total = body.countTotal;
    const known = new Set(this.records.map(({ id }) => id));
    this.records.push(...body.records.filter(({ id }) => !known.has(id)));
    return body.records;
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
   * Открывает вкладку "APPS" и ждёт, пока список покажет первую порцию.
   */
  async openAppsTab(): Promise<void> {
    const { baseUrl } = data.credentials;
    const list = this.page.waitForResponse((response) => isListPage(response, 0), {
      timeout: data.loginTimeoutMs,
    });
    list.catch(() => undefined);
    await test.step(`Открыть вкладку APPS [путь=${data.routes.apps}]`, async () => {
      await this.page.goto(new URL(data.routes.apps, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await test.step(`Дождаться списка версий [api=${data.api.list}]`, async () => {
      const versions = (await this.collectRecords(await list)).map(formatVersion);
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
   * приложения "EZ LYNK ELD" с несколькими версиями.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAppsTab();
    if (this.total < data.minVersions) {
      throw new Error(
        `Preconditions: у "${data.applicationName}" ${this.total} версий, нужно не меньше ${data.minVersions}`,
      );
    }
  }

  /**
   * Прокручивает список, пока бесконечная прокрутка не подгрузит все версии, и сохраняет записи API.
   */
  async loadAllRows(): Promise<void> {
    for (
      let loaded = await this.versionRows.count();
      loaded < this.total;
      loaded = await this.versionRows.count()
    ) {
      const nextPage = this.page.waitForResponse((response) => isListPage(response, loaded), {
        timeout: data.loginTimeoutMs,
      });
      nextPage.catch(() => undefined);
      await test.step(`Прокрутить список версий [загружено=${loaded}, всего=${this.total}]`, async () => {
        await this.versionRows.last().scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, data.scrollStepPx);
        await this.collectRecords(await nextPage);
        await this.versionRows.nth(loaded).waitFor();
      });
    }
  }

  /**
   * Читает номер версии и весь видимый текст каждой строки списка.
   * @returns Строки в порядке списка.
   */
  readRows(): Promise<VersionRow[]> {
    return test.step(`Прочитать подписи строк [подпись=${data.currentVersionLabel}]`, () =>
      this.versionRows.evaluateAll((rows) =>
        rows.map((row) => ({
          version: row.querySelector('.name')?.textContent?.trim() ?? '',
          label:
            (
              row.querySelector(
                'app-table-body-cell.extra-menu div.additional-info',
              ) as HTMLElement | null
            )?.innerText.trim() ?? '',
          text: (row as HTMLElement).innerText,
        })),
      ));
  }

  /**
   * Находит номер версии последней добавленной записи (наибольший id в ответах списка).
   * @returns Номер версии записи с наибольшим id.
   */
  findLastAddedVersion(): string {
    const last = this.records.reduce((max, record) => (record.id > max.id ? record : max));
    return formatVersion(last);
  }

  /**
   * Сценарий AA-901309-001: подпись "Current version" только у последней добавленной версии.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkCurrentVersionLabel({
    appsCurrentVersionPage: page,
    expectedResult,
  }: AppsCurrentVersionFixtures): Promise<void> {
    // Шаг 1: найти подпись "Current version" — загружаем весь список и читаем подписи всех строк.
    await page.loadAllRows();
    const rows = await page.readRows();
    const phrase = data.currentVersionLabel.toLowerCase();
    const labelled = rows
      .filter(({ label }) => label === data.currentVersionLabel)
      .map(({ version }) => version);
    const mentioning = rows
      .filter(({ text }) => text.toLowerCase().includes(phrase))
      .map(({ version }) => version);
    const lastAdded = page.findLastAddedVersion();
    // 1.1: подпись ровно у одной строки — версии с наибольшим id (последней добавленной),
    // в остальных строках этой подписи нет нигде; прочитан весь список (больше одной версии).
    await page.checkDeepEqual(
      {
        rows: rows.length,
        apiRecords: page.records.length,
        severalVersions: rows.length >= data.minVersions,
        labelled,
        mentioning,
      },
      {
        rows: page.total,
        apiRecords: page.total,
        severalVersions: true,
        labelled: [lastAdded],
        mentioning: [lastAdded],
      },
      '1.1 Подпись "Current version" только у последней добавленной версии',
      expectedResult,
    );
  }
}
