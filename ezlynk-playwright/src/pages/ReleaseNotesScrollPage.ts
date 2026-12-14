import { expect, test, type Locator, type Page } from '@playwright/test';
import { RELEASE_NOTES_SCROLL as data } from '../testdata/releaseNotesScroll.js';
import { WebPageObject } from './WebPageObject.w7.js';

type ReleaseNotesScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/releaseNotesScrollFixtures.js').test>[2]
>[0];

/** Ответ списка записей вкладки раздела Release Notes. */
type ReleaseNotesList = {
  countTotal: number;
  records: unknown[];
};

/** Положение прокрутки окна и записи списка Release Notes. */
type ScrollState = {
  /** Текущее смещение прокрутки окна. */
  y: number;
  /** Максимальное смещение прокрутки окна. */
  max: number;
  /** Ключи всех строк списка (Version | Platform | Date Added) в порядке отображения. */
  keys: string[];
  /** Ключи строк, целиком находящихся в видимой области. */
  visible: string[];
  /** Ключи строк, целиком находящихся ниже видимой области. */
  below: string[];
};

/** Раздел "Release Notes (What's New)" администратора: прокрутка списка записей. */
export class ReleaseNotesScrollPage extends WebPageObject {
  /** Ключи записей списка в порядке отображения до прокрутки. */
  private keysBeforeScroll: string[] = [];
  /** Ключи записей, видимых до прокрутки. */
  private visibleBeforeScroll: string[] = [];
  /** Общее число записей вкладки по ответу сервера. */
  private totalCount = 0;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки списка Release Notes.
   * @returns Локатор строк таблицы.
   */
  get releaseNoteRows(): Locator {
    return this.page.locator('app-table-body-row');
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
    // Признак входа — меню администратора: адрес после входа иногда меняется позже отрисовки меню.
    await test.step(`Дождаться меню администратора [локатор=${data.menu.supportLogs}]`, async () => {
      await expect(this.page.locator(data.menu.supportLogs)).toBeVisible({
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Открывает раздел "Release Notes (What's New)" через меню "General Settings"
   * и ждёт отрисовки записей первой порции списка.
   * @returns Ответ первой порции списка.
   */
  async openReleaseNotes(): Promise<ReleaseNotesList> {
    await this.click(
      this.page.locator('a.sidebar-item').filter({ hasText: data.menu.generalSettings }),
    );
    const listResponse = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname.startsWith(data.api.listPrefix) &&
          url.searchParams.get('skip') === '0' &&
          response.ok()
        );
      },
      { timeout: data.loginTimeoutMs },
    );
    await this.click(this.page.locator(data.menu.releaseNotes));
    const list = (await (await listResponse).json()) as ReleaseNotesList;
    await test.step(`Дождаться записей списка Release Notes [путь=${data.routes.releaseNotes}, записей=${list.records.length}]`, async () => {
      await expect(this.page).toHaveURL(new RegExp(data.routes.releaseNotes));
      await expect(this.releaseNoteRows).toHaveCount(list.records.length, {
        timeout: data.loginTimeoutMs,
      });
    });
    return list;
  }

  /**
   * Читает положение прокрутки окна и ключи строк списка относительно видимой области.
   * @returns Состояние прокрутки и записи списка.
   */
  readScrollState(): Promise<ScrollState> {
    return this.releaseNoteRows.evaluateAll((rows, keyCellCount) => {
      const root = document.scrollingElement ?? document.documentElement;
      const named = rows.map((row) => ({
        key: Array.from(row.querySelectorAll(':scope > app-table-body-cell'))
          .slice(0, keyCellCount)
          .map((cell) => cell.textContent?.trim() ?? '')
          .join(' | '),
        rect: row.getBoundingClientRect(),
      }));
      return {
        y: window.scrollY,
        max: root.scrollHeight - window.innerHeight,
        keys: named.map(({ key }) => key),
        visible: named
          .filter(({ rect }) => rect.top >= 0 && rect.bottom <= window.innerHeight)
          .map(({ key }) => key),
        below: named.filter(({ rect }) => rect.top >= window.innerHeight).map(({ key }) => key),
      };
    }, data.keyCellCount);
  }

  /**
   * Шаг 1: прокручивает список колесом мыши вниз до конца — пока не загружены все записи
   * и окно не прокручено до упора.
   * @returns Состояние прокрутки после шага.
   */
  scrollReleaseNotesToEnd(): Promise<ScrollState> {
    return test.step(`Прокрутить список Release Notes вниз до конца [записей=${this.totalCount}]`, async () => {
      await this.page.mouse.move(data.viewport.width / 2, data.viewport.height / 2);
      await expect(async () => {
        await this.page.mouse.wheel(0, data.wheelStepPx);
        const state = await this.readScrollState();
        expect(state.keys.length).toBeGreaterThanOrEqual(this.totalCount);
        expect(state.y).toBeGreaterThanOrEqual(state.max - 1);
      }).toPass({ intervals: [200], timeout: data.scrollTimeoutMs });
      return this.readScrollState();
    });
  }

  /**
   * Выполняет Preconditions: вход администратором, раздел "Release Notes (What's New)",
   * список длиннее экрана, прокрутка в начале; фиксирует порядок и видимые записи до прокрутки.
   */
  async prepareCase(): Promise<void> {
    await this.page.setViewportSize(data.viewport);
    await this.logIn();
    const list = await this.openReleaseNotes();
    const state = await this.readScrollState();
    if (state.y !== 0) throw new Error(`Прокрутка не в начале списка: ${state.y}`);
    if (state.below.length === 0 || list.countTotal <= state.visible.length)
      throw new Error('Список Release Notes помещается на экран — условие кейса не выполнено');
    this.totalCount = list.countTotal;
    this.keysBeforeScroll = state.keys;
    this.visibleBeforeScroll = state.visible;
  }

  /**
   * Сценарий AA-901253-001: прокрутка списка Release Notes до конца не теряет, не дублирует
   * и не переставляет записи.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkScrollKeepsReleaseNotes({
    releaseNotesScrollPage: page,
    expectedResult,
  }: ReleaseNotesScrollFixtures): Promise<void> {
    // Шаг 1: прокрутить список вниз до конца.
    const after = await page.scrollReleaseNotesToEnd();
    // 1.1: видимая часть списка меняется — окно прокручено.
    await page.checkMinimum(
      after.y,
      1,
      'Смещение прокрутки списка Release Notes',
      data.expected.scrolled,
    );
    // 1.1: видимая часть списка меняется — записи, видимые до прокрутки, ушли из окна.
    await page.checkDeepEqual(
      page.visibleBeforeScroll.filter((key) => after.visible.includes(key)),
      [],
      'Записи, видимые и до, и после прокрутки',
      data.expected.visibleChanged,
    );
    // 1.1: зафиксированные до прокрутки записи не пропали и стоят в прежнем порядке.
    await page.checkDeepEqual(
      after.keys.slice(0, page.keysBeforeScroll.length),
      page.keysBeforeScroll,
      'Записи в начале списка после прокрутки',
      data.expected.orderKept,
    );
    // 1.1: записи не дублируются.
    await page.checkDeepEqual(
      after.keys.filter((key, index) => after.keys.indexOf(key) !== index),
      [],
      'Повторяющиеся записи в списке после прокрутки',
      expectedResult,
    );
  }
}
