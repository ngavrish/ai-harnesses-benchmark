import { expect, test, type Locator, type Page } from '@playwright/test';
import { SUPPORT_LOGS_SCROLL as data } from '../testdata/supportLogsScroll.js';
import { WebPageObject } from './WebPageObject.w7.js';

type SupportLogsScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/supportLogsScrollFixtures.js').test>[2]
>[0];

/** Ответ списка логов страницы "Mobile and AA Logs". */
type SupportLogList = {
  countTotal: number;
  records: { supportLogFiles: { fileName: string }[] }[];
};

/** Положение прокрутки окна и записи списка относительно видимой области. */
type ScrollState = {
  /** Текущее смещение прокрутки окна. */
  y: number;
  /** Максимальное смещение прокрутки окна. */
  max: number;
  /** Записи (первый файл строки), целиком ниже видимой области. */
  below: string[];
  /** Записи (первый файл строки), целиком в видимой области. */
  visible: string[];
};

/** Страница "Mobile and AA Logs" (меню "Support Logs"): прокрутка списка логов. */
export class SupportLogsScrollPage extends WebPageObject {
  /** Записи, которые до прокрутки находились ниже видимой области. */
  private hiddenBeforeScroll: string[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки списка логов.
   * @returns Локатор строк таблицы логов.
   */
  get logRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Учётная запись входа: администратор AA; наследники могут входить другой учётной записью.
   * @returns Адрес стенда, логин, пароль и имя переменной окружения с логином.
   */
  protected get credentials(): {
    baseUrl: string;
    email: string;
    password: string;
    envName: string;
  } {
    return { ...data.adminCredentials, envName: 'ADMIN_EMAIL' };
  }

  /**
   * Выполняет вход учётной записью страницы (по умолчанию — администратором AA).
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password, envName } = this.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${envName}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    // Признак входа — меню администратора: адрес после входа иногда меняется позже отрисовки меню.
    await test.step(`Дождаться меню администратора [локатор=${data.menu.supportLogs}]`, async () => {
      await expect(this.page.locator(data.menu.supportLogs)).toBeVisible({
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Открывает страницу "Mobile and AA Logs" через меню "Support Logs" и ждёт отрисовки
   * записей из ответа списка.
   * @returns Имена первых файлов записей списка в порядке сервера.
   */
  async openSupportLogs(): Promise<string[]> {
    const listResponse = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          url.searchParams.get('skip') === '0' &&
          response.ok()
        );
      },
      { timeout: data.loginTimeoutMs },
    );
    await this.click(this.page.locator(data.menu.supportLogs));
    const list = (await (await listResponse).json()) as SupportLogList;
    const fileNames = list.records.map((record) => record.supportLogFiles[0]?.fileName ?? '');
    await test.step(`Дождаться записей списка логов [путь=${data.routes.supportLogs}, записей=${fileNames.length}]`, async () => {
      await expect(this.logRows.locator('.log-file-view').first()).toBeVisible({
        timeout: data.loginTimeoutMs,
      });
      await expect
        .poll(() => this.readFirstFileNames(), { timeout: data.loginTimeoutMs })
        .toEqual(fileNames);
    });
    return fileNames;
  }

  /**
   * Читает имя первого файла каждой строки списка.
   * @returns Имена первых файлов строк в порядке отображения.
   */
  readFirstFileNames(): Promise<string[]> {
    return this.logRows.evaluateAll((rows) =>
      rows.map((row) => row.querySelector('.log-file-view')?.textContent?.trim() ?? ''),
    );
  }

  /**
   * Читает положение прокрутки окна и расположение записей относительно видимой области.
   * @returns Состояние прокрутки и записи ниже видимой области и внутри неё.
   */
  readScrollState(): Promise<ScrollState> {
    return this.logRows.evaluateAll((rows) => {
      const root = document.scrollingElement ?? document.documentElement;
      const named = rows.map((row) => ({
        name: row.querySelector('.log-file-view')?.textContent?.trim() ?? '',
        rect: row.getBoundingClientRect(),
      }));
      return {
        y: window.scrollY,
        max: root.scrollHeight - window.innerHeight,
        below: named.filter(({ rect }) => rect.top >= window.innerHeight).map(({ name }) => name),
        visible: named
          .filter(({ rect }) => rect.top >= 0 && rect.bottom <= window.innerHeight)
          .map(({ name }) => name),
      };
    });
  }

  /**
   * Шаг 1: прокручивает список логов колесом мыши вниз до конца прокрутки.
   * @returns Состояние прокрутки после шага.
   */
  scrollLogsDown(): Promise<ScrollState> {
    const distance = Math.round(data.viewport.height * data.scrollStepRatio);
    return test.step(`Прокрутить список логов вниз [пикселей=${distance}]`, async () => {
      await this.page.mouse.move(data.viewport.width / 2, data.viewport.height / 2);
      await expect(async () => {
        await this.page.mouse.wheel(0, distance);
        const state = await this.readScrollState();
        expect(state.y).toBeGreaterThanOrEqual(state.max - 1);
      }).toPass({ timeout: data.scrollTimeoutMs });
      return this.readScrollState();
    });
  }

  /**
   * Выполняет Preconditions: окно, в которое список логов не помещается, вход администратором,
   * страница "Mobile and AA Logs", прокрутка в начале списка; запоминает записи ниже видимой области.
   */
  async prepareCase(): Promise<void> {
    await this.page.setViewportSize(data.viewport);
    await this.logIn();
    await this.openSupportLogs();
    const state = await this.readScrollState();
    if (state.y !== 0) throw new Error(`Прокрутка не в начале списка: ${state.y}`);
    if (state.below.length === 0)
      throw new Error('Список логов помещается в видимую область — нет записей ниже неё');
    this.hiddenBeforeScroll = state.below;
  }

  /**
   * Сценарий AA-901166-001: прокрутка списка логов вниз показывает записи ниже видимой области.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkScrollRevealsLowerLogs({
    supportLogsScrollPage: page,
    expectedResult,
  }: SupportLogsScrollFixtures): Promise<void> {
    // Шаг 1: прокрутить список логов вниз.
    const after = await page.scrollLogsDown();
    // 1.1: список прокрутился.
    await page.checkMinimum(after.y, 1, 'Смещение прокрутки списка логов', data.expected.scrolled);
    // 1.1: записи, бывшие ниже видимой области, теперь видны.
    await page.checkDeepEqual(
      page.hiddenBeforeScroll.filter((name) => after.visible.includes(name)),
      page.hiddenBeforeScroll,
      'Записи ниже видимой области, ставшие видимыми',
      expectedResult,
    );
  }
}
