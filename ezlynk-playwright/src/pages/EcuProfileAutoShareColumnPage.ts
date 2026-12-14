import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_AUTO_SHARE_COLUMN as data } from '../testdata/ecuProfileAutoShareColumn.js';
import { ECU_PROFILE_BINARY_DOWNLOAD as loginData } from '../testdata/ecuProfileBinaryDownload.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type AutoShareColumnFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoShareColumnFixtures.js').test>[2]
>[0];

/**
 * Экранирует текст для регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`);
}

/**
 * Формирует регулярное выражение полного набора подписей заголовка в заданном порядке.
 * @param labels Подписи столбцов.
 * @returns Регулярное выражение текста строки заголовка.
 */
function formatHeaderText(labels: string[]): RegExp {
  return new RegExp(`^\\s*${labels.map(formatRegExpLiteral).join('\\s+')}\\s*$`);
}

/** Раздел "ECU Profiles" техника: столбцы таблицы папки Cal ID на вкладках PUBLIC и DRAFT (AA-900279-001). */
export class EcuProfileAutoShareColumnPage extends EcuProfileBinaryDownloadPage {
  /** Cal ID первой папки вкладки PUBLIC, прочитанный на шаге 1. */
  private calId = '';

  /**
   * Находит строки таблицы папок Cal ID или профилей.
   * @returns Локатор строк таблицы.
   */
  get bodyRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит ячейку Cal ID первой строки таблицы вкладки.
   * @returns Локатор ячейки Cal ID.
   */
  get firstCalIdCell(): Locator {
    return this.bodyRows.first().locator('.calid-name');
  }

  /**
   * Находит ячейку Cal ID строки таблицы вкладки по точному названию.
   * @param calId Название Cal ID.
   * @returns Локатор ячейки Cal ID.
   */
  getCalIdCell(calId: string): Locator {
    return this.page.locator('app-table-body-row .calid-name', {
      hasText: formatExactText(calId),
    });
  }

  /**
   * Находит строку заголовка таблицы.
   * @returns Локатор строки заголовка.
   */
  get headerRow(): Locator {
    return this.page.locator('app-table-header-row');
  }

  /**
   * Находит подпись столбца заголовка таблицы по точному тексту.
   * @param label Подпись столбца.
   * @returns Локатор подписи.
   */
  getHeaderLabel(label: string): Locator {
    return this.headerRow
      .locator('app-table-header-cell .cell-name')
      .filter({ hasText: formatExactText(label) });
  }

  /**
   * Находит видимый индикатор загрузки страницы.
   * @returns Локатор индикатора.
   */
  get loadingSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible');
  }

  /**
   * Открывает корневую вкладку раздела и дожидается загруженного списка папок Cal ID.
   * @param route Путь вкладки PUBLIC или DRAFT.
   */
  async openTab(route: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, loginData.credentials.baseUrl).href, {
        timeout: data.slowResponseTimeoutMs,
      });
    });
    await test.step(`Дождаться списка папок Cal ID [путь=${route}, тайм-аут=${data.slowResponseTimeoutMs}]`, async () => {
      await this.firstCalIdCell.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs });
      await this.loadingSpinner.waitFor({ state: 'hidden', timeout: data.slowResponseTimeoutMs });
    });
  }

  /**
   * Открывает папку Cal ID кликом по ячейке и дожидается страницы папки с заголовком таблицы профилей.
   * @param cell Ячейка Cal ID в таблице вкладки.
   * @param folder Раздел папки в адресе: public или draft.
   * @param calId Название Cal ID.
   */
  async openCalIdFolder(cell: Locator, folder: 'public' | 'draft', calId: string): Promise<void> {
    let listLoaded = this.waitForProfileList(folder, calId);
    await this.click(cell);
    await test.step(`Дождаться страницы папки [раздел=${folder}, cal_id=${calId}]`, async () => {
      await this.page.waitForURL(
        (url) => decodeURIComponent(url.pathname) === `/wp/ecuProfile/list/${folder}/${calId}`,
        { timeout: data.slowResponseTimeoutMs },
      );
      // Стенд изредка отдаёт ошибку или пустой список папки: страница показывает пустую заглушку
      // вместо таблицы. Это сбой подготовки — папку открываем повторно перезагрузкой страницы.
      if (!(await listLoaded)) {
        listLoaded = this.waitForProfileList(folder, calId);
        await this.page.reload({ timeout: data.slowResponseTimeoutMs });
        await listLoaded;
      }
      await this.getHeaderLabel(data.nameColumn).waitFor({
        state: 'visible',
        timeout: data.slowResponseTimeoutMs,
      });
    });
  }

  /**
   * Ожидает ответ API со списком профилей папки Cal ID.
   * @param folder Раздел папки: public или draft.
   * @param calId Название Cal ID.
   * @returns true, если ответ успешный и в папке есть профили или вложенные папки.
   */
  async waitForProfileList(folder: 'public' | 'draft', calId: string): Promise<boolean> {
    const apiPath = `/api/ECUProfile/list/${folder}/${calId}`;
    const response = await this.page.waitForResponse(
      (item) => decodeURIComponent(new URL(item.url()).pathname) === apiPath,
      { timeout: data.slowResponseTimeoutMs },
    );
    if (!response.ok()) return false;
    const body = (await response.json()) as { profiles?: unknown[]; folders?: unknown[] };
    return (body.profiles?.length ?? 0) + (body.folders?.length ?? 0) > 0;
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN. Перезагрузка приложения после "Access now"
   * на стенде бывает дольше минуты, поэтому ожидания используют увеличенный тайм-аут.
   */
  override async logIn(): Promise<void> {
    const { baseUrl, email, password } = loginData.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.slowResponseTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.slowResponseTimeoutMs });
    });
    if (!this.page.url().includes(loginData.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${loginData.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(loginData.routes.onboarding),
        { timeout: data.slowResponseTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие вкладки PUBLIC раздела "ECU Profiles".
   */
  async prepareAutoShareColumnCase(): Promise<void> {
    await this.logIn();
    await this.openTab(data.routes.publicTab);
  }

  /**
   * Шаг 1: открывает первую папку Cal ID вкладки PUBLIC и запоминает её Cal ID.
   */
  async openFirstPublicFolder(): Promise<void> {
    this.calId = (await this.firstCalIdCell.innerText()).trim();
    await this.openCalIdFolder(this.firstCalIdCell, 'public', this.calId);
  }

  /**
   * Шаг 2: открывает папку с тем же Cal ID на вкладке DRAFT.
   */
  async openSameDraftFolder(): Promise<void> {
    await this.openTab(data.routes.draftTab);
    const cell = this.getCalIdCell(this.calId);
    await this.waitFor(cell);
    await this.openCalIdFolder(cell, 'draft', this.calId);
  }

  /**
   * Сценарий AA-900279-001: столбец "Auto Share" есть в public-папке Cal ID и отсутствует в draft-папке.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoShareColumn({
    autoShareColumnPage: page,
    expectedResult,
  }: AutoShareColumnFixtures): Promise<void> {
    await page.openFirstPublicFolder();
    await page.checkText(
      page.headerRow,
      formatHeaderText(data.publicColumns),
      data.expected.publicColumns,
    );
    await page.openSameDraftFolder();
    await page.checkText(
      page.headerRow,
      formatHeaderText(data.draftColumns),
      data.expected.draftColumns,
    );
    await page.checkElementCount(page.getHeaderLabel(data.autoShareColumn), 0, expectedResult);
  }
}
