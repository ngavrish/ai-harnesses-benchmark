import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { BASELINES_MAKE_FILTER as data } from '../testdata/baselinesMakeFilter.w7.js';
import { WebPageObject } from './WebPageObject.w7-1.js';

type BaselinesMakeFilterFixtures = Parameters<
  Parameters<typeof import('../testdata/baselinesMakeFilterFixtures.w7.js').test>[2]
>[0];

/** Ответ списка Cal ID вкладки "BASELINES". */
type BaselineList = {
  countTotal: number;
  records: { value: { calId: string; make: { name: string } | null } }[];
};

/** Вкладка "BASELINES" раздела "Baselines & Configurations": фильтр "Vehicle make". */
export class BaselinesMakeFilterPage extends WebPageObject {
  /** Cal ID выбранного производителя, записанные из списка перед шагом 1. */
  private recordedCalIds: string[] = [];
  /** Производители Cal ID из ответов порций нефильтрованного списка. */
  private readonly makeByCalId = new Map<string, string>();
  /** Разбор ответов порций нефильтрованного списка. */
  private readonly pendingListBodies: Promise<void>[] = [];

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
   * Находит кнопку фильтра "Vehicle make" (и в исходном, и в заполненном состоянии).
   * @returns Локатор кнопки фильтра.
   */
  get makeFilterButton(): Locator {
    return this.page.locator('app-dropdown-match-filter').filter({ hasText: /vehicle make/i });
  }

  /**
   * Находит выпадающий список производителей фильтра.
   * @returns Локатор контейнера пунктов фильтра.
   */
  get makeFilterItems(): Locator {
    return this.page.locator('app-dropdown-items-container.for-filter');
  }

  /**
   * Находит пункт выпадающего списка с выбираемым производителем.
   * @returns Локатор пункта "Heavy Duty Cummins".
   */
  get makeOption(): Locator {
    return this.makeFilterItems.locator('app-check-box').filter({ hasText: data.filter.make });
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
    await test.step(`Дождаться меню администратора [локатор=${data.menu.supportLogs}]`, async () => {
      await expect(this.page.locator(data.menu.supportLogs)).toBeVisible({
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Ожидает первую порцию списка Cal ID с заданным значением параметра производителя.
   * @param makeParam Значение параметра производителя в запросе: "true" или null (без фильтра).
   * @returns Ожидание ответа списка.
   */
  waitForFirstListPortion(makeParam: string | null): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          url.searchParams.get('skip') === '0' &&
          url.searchParams.get(data.filter.makeParam) === makeParam &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
  }

  /**
   * Читает Cal ID строк списка в порядке отображения.
   * @returns Cal ID строк таблицы.
   */
  readCalIds(): Promise<string[]> {
    return this.calIdRows.evaluateAll((rows) =>
      rows.map(
        (row) => row.querySelectorAll(':scope > app-table-body-cell')[1]?.textContent?.trim() ?? '',
      ),
    );
  }

  /**
   * Ожидает, что строки таблицы совпадают с первой порцией ответа списка.
   * @param response Ответ первой порции списка.
   * @returns Разобранный ответ списка.
   */
  async waitForRowsOf(response: Response): Promise<BaselineList> {
    const list = (await response.json()) as BaselineList;
    const calIds = list.records.map((record) => record.value.calId);
    await test.step(`Дождаться записей списка Cal ID [записей=${calIds.length}, всего=${list.countTotal}]`, async () => {
      await expect.poll(() => this.readCalIds(), { timeout: data.listTimeoutMs }).toEqual(calIds);
    });
    return list;
  }

  /**
   * Открывает вкладку "BASELINES" через меню "Vehicle Configuration" → "Baselines & Configurations".
   * @returns Первая порция нефильтрованного списка.
   */
  async openBaselines(): Promise<BaselineList> {
    await this.click(
      this.page.locator('a.sidebar-item').filter({ hasText: data.menu.vehicleConfiguration }),
    );
    const listResponse = this.waitForFirstListPortion(null);
    await this.click(this.page.locator(data.menu.baselinesAndConfigurations));
    const list = await this.waitForRowsOf(await listResponse);
    await this.checkUrl(this.page, new RegExp(data.routes.baselines));
    return list;
  }

  /**
   * Запоминает производителей Cal ID из ответа порции нефильтрованного списка, который запросило
   * само приложение при открытии вкладки или прокрутке.
   * @param response Ответ страницы.
   */
  private readonly collectListMakes = (response: Response): void => {
    const url = new URL(response.url());
    if (
      response.request().method() !== 'GET' ||
      url.pathname !== data.api.list ||
      url.searchParams.has(data.filter.makeParam) ||
      !response.ok()
    )
      return;
    const parsed = response.json().then(
      (list: BaselineList) => {
        for (const record of list.records)
          this.makeByCalId.set(record.value.calId, record.value.make?.name ?? '');
      },
      () => undefined,
    );
    this.pendingListBodies.push(parsed);
  };

  /**
   * Записывает Cal ID выбранного производителя: прокручивает нефильтрованный список до конца,
   * Cal ID берёт из строк на экране, производителя — из ответов порций, которые запросило
   * приложение при прокрутке (в строке таблицы производитель не показан).
   * @param total Общее число записей нефильтрованного списка.
   */
  async recordMakeCalIds(total: number): Promise<void> {
    const all = await this.scrollListToEnd(total, 'нефильтрованный');
    await Promise.all(this.pendingListBodies);
    const missingFord = data.fordCalIds.filter((calId) => !all.includes(calId));
    if (missingFord.length > 0)
      throw new Error(`В списке нет Cal ID Ford: ${missingFord.join(', ')}`);
    const unknown = all.filter((calId) => !this.makeByCalId.has(calId));
    if (unknown.length > 0)
      throw new Error(`Нет производителя для строк: ${unknown.slice(0, 5).join(', ')}`);
    this.recordedCalIds = all.filter((calId) => this.makeByCalId.get(calId) === data.filter.make);
    if (this.recordedCalIds.length === 0)
      throw new Error(`В списке нет Cal ID производителя ${data.filter.make}`);
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "BASELINES" без фильтра,
   * запись Cal ID производителя "Heavy Duty Cummins".
   */
  async prepareCase(): Promise<void> {
    await this.page.setViewportSize(data.viewport);
    await this.logIn();
    this.page.on('response', this.collectListMakes);
    try {
      const list = await this.openBaselines();
      await this.checkText(this.makeFilterButton, data.filter.label);
      await this.recordMakeCalIds(list.countTotal);
    } finally {
      this.page.off('response', this.collectListMakes);
    }
  }

  /**
   * Шаг 1: открывает фильтр "Vehicle make".
   */
  async openMakeFilter(): Promise<void> {
    await this.click(this.makeFilterButton);
    await this.checkClass(this.makeFilterItems, /\bopen\b/);
  }

  /**
   * Шаг 2: отмечает производителя и ждёт отфильтрованную первую порцию списка.
   * @returns Общее число записей отфильтрованного списка.
   */
  async selectMake(): Promise<number> {
    const listResponse = this.waitForFirstListPortion('true');
    await this.click(this.makeOption);
    const list = await this.waitForRowsOf(await listResponse);
    return list.countTotal;
  }

  /**
   * Догружает список колесом мыши до конца.
   * @param total Общее число записей списка.
   * @param kind Вид списка для названия шага: нефильтрованный или отфильтрованный.
   * @returns Cal ID всех строк списка.
   */
  scrollListToEnd(total: number, kind: string): Promise<string[]> {
    return test.step(`Прокрутить ${kind} список Cal ID до конца [записей=${total}]`, async () => {
      await this.page.mouse.move(data.viewport.width / 2, data.viewport.height - 100);
      await expect(async () => {
        await this.page.mouse.wheel(0, data.wheelStepPx);
        expect((await this.readCalIds()).length).toBeGreaterThanOrEqual(total);
      }).toPass({ intervals: [200], timeout: data.listTimeoutMs });
      return this.readCalIds();
    });
  }

  /**
   * Cleanup: сбрасывает фильтр кнопкой "×" рядом с "1 vehicle make", если он выбран.
   */
  async resetMakeFilter(): Promise<void> {
    const label = (await this.makeFilterButton.textContent())?.trim();
    if (label !== data.filter.selectedLabel) return;
    const listResponse = this.waitForFirstListPortion(null);
    await this.click(this.makeFilterButton.locator('img.clear-icon'));
    await listResponse;
    await this.checkText(this.makeFilterButton, data.filter.label);
  }

  /**
   * Сценарий AA-901176-001: фильтр "Vehicle make" оставляет в списке только Cal ID
   * выбранного производителя.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkMakeFilterKeepsOnlySelectedMake({
    baselinesMakeFilterPage: page,
    expectedResult,
  }: BaselinesMakeFilterFixtures): Promise<void> {
    // Шаг 1: открыть фильтр "Vehicle make".
    await page.openMakeFilter();
    // Шаг 2: отметить "Heavy Duty Cummins".
    const total = await page.selectMake();
    // 2.1: на кнопке фильтра отображается "1 vehicle make".
    await page.checkText(page.makeFilterButton, data.filter.selectedLabel, data.expected.label);
    const calIds = await page.scrollListToEnd(total, 'отфильтрованный');
    // 2.1: Cal ID производителя Ford в списке не остались.
    await page.checkDeepEqual(
      data.fordCalIds.filter((calId) => calIds.includes(calId)),
      [],
      'Cal ID Ford в отфильтрованном списке',
      data.expected.noFord,
    );
    // 2.1: в списке остаются только (и все) записанные Cal ID выбранного производителя.
    await page.checkDeepEqual(
      [...calIds].sort(),
      [...page.recordedCalIds].sort(),
      `Cal ID отфильтрованного списка и записанные Cal ID ${data.filter.make}`,
      expectedResult,
    );
  }
}
