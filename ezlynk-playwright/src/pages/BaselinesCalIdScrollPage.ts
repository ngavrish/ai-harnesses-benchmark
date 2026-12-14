import { expect, test, type Locator, type Page } from '@playwright/test';
import { BASELINES_CAL_ID_SCROLL as data } from '../testdata/baselinesCalIdScroll.js';
import { WebPageObject } from './WebPageObject.w7.js';

type BaselinesCalIdScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/baselinesCalIdScrollFixtures.js').test>[2]
>[0];

/** Ответ списка Cal ID вкладки "BASELINES". */
type BaselineList = {
  countTotal: number;
  records: { value: { calId: string } }[];
};

/** Положение прокрутки окна и записи списка Cal ID. */
type ScrollState = {
  /** Текущее смещение прокрутки окна. */
  y: number;
  /** Максимальное смещение прокрутки окна. */
  max: number;
  /** Cal ID всех строк списка в порядке отображения. */
  calIds: string[];
  /** Cal ID строк, целиком находящихся в видимой области. */
  visible: string[];
  /** Cal ID строк, целиком находящихся ниже видимой области. */
  below: string[];
};

/** Вкладка "BASELINES" раздела "Baselines & Configurations": прокрутка списка Cal ID. */
export class BaselinesCalIdScrollPage extends WebPageObject {
  /** Cal ID списка в порядке отображения до прокрутки. */
  private calIdsBeforeScroll: string[] = [];
  /** Cal ID, видимые до прокрутки. */
  private visibleBeforeScroll: string[] = [];
  /** Общее число записей списка по ответу сервера. */
  private totalCount = 0;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки списка Cal ID.
   * @returns Локатор строк таблицы.
   */
  get calIdRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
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
   * Открывает вкладку "BASELINES" через меню "Vehicle Configuration" → "Baselines & Configurations"
   * и ждёт отрисовки записей первой порции списка.
   * @returns Ответ первой порции списка Cal ID.
   */
  async openBaselines(): Promise<BaselineList> {
    await this.click(
      this.page.locator('a.sidebar-item').filter({ hasText: data.menu.vehicleConfiguration }),
    );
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
    await this.click(this.page.locator(data.menu.baselinesAndConfigurations));
    const list = (await (await listResponse).json()) as BaselineList;
    const calIds = list.records.map((record) => record.value.calId);
    await test.step(`Дождаться записей списка Cal ID [путь=${data.routes.baselines}, записей=${calIds.length}]`, async () => {
      await expect(this.page).toHaveURL(new RegExp(data.routes.baselines));
      await expect
        .poll(async () => (await this.readScrollState()).calIds, {
          timeout: data.loginTimeoutMs,
        })
        .toEqual(calIds);
    });
    return list;
  }

  /**
   * Читает положение прокрутки окна и Cal ID строк списка относительно видимой области.
   * @returns Состояние прокрутки и записи списка.
   */
  readScrollState(): Promise<ScrollState> {
    return this.calIdRows.evaluateAll((rows) => {
      const root = document.scrollingElement ?? document.documentElement;
      const named = rows.map((row) => ({
        calId: row.querySelectorAll(':scope > app-table-body-cell')[1]?.textContent?.trim() ?? '',
        rect: row.getBoundingClientRect(),
      }));
      return {
        y: window.scrollY,
        max: root.scrollHeight - window.innerHeight,
        calIds: named.map(({ calId }) => calId),
        visible: named
          .filter(({ rect }) => rect.top >= 0 && rect.bottom <= window.innerHeight)
          .map(({ calId }) => calId),
        below: named.filter(({ rect }) => rect.top >= window.innerHeight).map(({ calId }) => calId),
      };
    });
  }

  /**
   * Шаг 1: прокручивает список Cal ID колесом мыши вниз до конца — пока не загружены все
   * записи и окно не прокручено до упора.
   * @returns Состояние прокрутки после шага.
   */
  scrollCalIdsToEnd(): Promise<ScrollState> {
    return test.step(`Прокрутить список Cal ID вниз до конца [записей=${this.totalCount}]`, async () => {
      await this.page.mouse.move(data.viewport.width / 2, data.viewport.height / 2);
      await expect(async () => {
        await this.page.mouse.wheel(0, data.wheelStepPx);
        const state = await this.readScrollState();
        expect(state.calIds.length).toBeGreaterThanOrEqual(this.totalCount);
        expect(state.y).toBeGreaterThanOrEqual(state.max - 1);
      }).toPass({ intervals: [200], timeout: data.scrollTimeoutMs });
      return this.readScrollState();
    });
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "BASELINES", список длиннее экрана,
   * прокрутка в начале; фиксирует порядок и видимые записи до прокрутки.
   */
  async prepareCase(): Promise<void> {
    await this.page.setViewportSize(data.viewport);
    await this.logIn();
    const list = await this.openBaselines();
    const state = await this.readScrollState();
    if (state.y !== 0) throw new Error(`Прокрутка не в начале списка: ${state.y}`);
    if (state.below.length === 0 || list.countTotal <= state.visible.length)
      throw new Error('Список Cal ID помещается на экран — условие кейса не выполнено');
    this.totalCount = list.countTotal;
    this.calIdsBeforeScroll = state.calIds;
    this.visibleBeforeScroll = state.visible;
  }

  /**
   * Сценарий AA-901170-001: прокрутка списка Cal ID до конца не теряет, не дублирует
   * и не переставляет записи.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkScrollKeepsCalIds({
    baselinesCalIdScrollPage: page,
    expectedResult,
  }: BaselinesCalIdScrollFixtures): Promise<void> {
    // Шаг 1: прокрутить список Cal ID вниз до конца.
    const after = await page.scrollCalIdsToEnd();
    // 1.1: видимая часть списка меняется — окно прокручено.
    await page.checkMinimum(after.y, 1, 'Смещение прокрутки списка Cal ID', data.expected.scrolled);
    // 1.1: видимая часть списка меняется — записи, видимые до прокрутки, ушли из окна.
    await page.checkDeepEqual(
      page.visibleBeforeScroll.filter((calId) => after.visible.includes(calId)),
      [],
      'Cal ID, видимые и до, и после прокрутки',
      data.expected.visibleChanged,
    );
    // 1.1: зафиксированные до прокрутки записи не пропали и стоят в прежнем порядке.
    await page.checkDeepEqual(
      after.calIds.slice(0, page.calIdsBeforeScroll.length),
      page.calIdsBeforeScroll,
      'Cal ID в начале списка после прокрутки',
      data.expected.orderKept,
    );
    // 1.1: записи не дублируются.
    await page.checkDeepEqual(
      after.calIds.filter((calId, index) => after.calIds.indexOf(calId) !== index),
      [],
      'Повторяющиеся Cal ID в списке после прокрутки',
      expectedResult,
    );
  }
}
