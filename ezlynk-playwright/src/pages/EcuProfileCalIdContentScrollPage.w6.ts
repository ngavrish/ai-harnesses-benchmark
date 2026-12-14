import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ECU_PROFILE_CAL_ID_CONTENT_SCROLL as data } from '../testdata/ecuProfileCalIdContentScroll.w6.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type CalIdContentScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCalIdContentScrollFixtures.w6.js').test>[2]
>[0];

type ListItem = { id: number };

type CalIdListBody = { countTotal?: number; folders?: ListItem[]; profiles?: ListItem[] };

/** Порция содержимого Cal ID, которую стенд отдал таблице в ответ на её запрос. */
type CalIdPortion = { rowIds: string[]; countTotal: number };

/** Результат одной попытки прокрутки: снимки видимой области и состояние списка. */
type ScrollAttempt = {
  snapshots: string[][];
  rendered: string[];
  served: string[];
  isListStable: boolean;
};

/**
 * Формирует test-id строк таблицы из ответа стенда на запрос таблицы: сначала папки, затем профили.
 * @param body Ответ стенда на запрос порции Cal ID.
 * @returns Значения test-id строк в порядке ответа.
 */
function formatCalIdRowIds(body: CalIdListBody): string[] {
  return [
    ...(body.folders ?? []).map((folder) => `ecu_folder_id_${folder.id}`),
    ...(body.profiles ?? []).map((profile) => `ecu_profile_id_${profile.id}`),
  ];
}

/** Страница папки Cal ID F_SUPERDUTY_1112_67LCA: прокрутка таблицы профилей и папок. */
export class EcuProfileCalIdContentScrollPage extends WebPageObject {
  /** Порции содержимого Cal ID, отданные стендом таблице, по значению skip. */
  private readonly calIdPortions = new Map<number, CalIdPortion>();

  /** Незавершённые разборы ответов на запросы таблицы. */
  private readonly pendingCalIdPortions: Promise<void>[] = [];

  private trackingCalIdPortions = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Выполняет вход техником A через форму входа и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Ожидает состояния элемента дольше тайм-аута метода: порции списка на стенде приходят медленно.
   * @param locator Локатор элемента.
   * @param state Ожидаемое состояние элемента.
   */
  async waitForSlowState(locator: Locator, state: 'visible' | 'attached'): Promise<void> {
    await test.step(`Дождаться состояния элемента [локатор=${locator}, состояние=${state}]`, () =>
      locator.waitFor({ state, timeout: data.listTimeoutMs }));
  }

  /**
   * Проверяет, что ответ — ответ стенда на запрос таблицей порции корня Cal ID.
   * @param response Ответ стенда на запрос страницы.
   * @returns true для успешного ответа на запрос порции корня Cal ID.
   */
  isCalIdPortionResponse(response: Response): boolean {
    const url = new URL(response.url());
    return (
      url.pathname === data.listApi &&
      !url.searchParams.has('folderId') &&
      response.request().method() === 'GET' &&
      response.ok()
    );
  }

  /**
   * Запоминает одну порцию, отданную стендом таблице; skip=0 начинает список заново.
   * @param response Ответ стенда на любой запрос страницы.
   */
  async recordCalIdPortion(response: Response): Promise<void> {
    if (!this.isCalIdPortionResponse(response)) return;
    const body = (await response.json().catch(() => null)) as CalIdListBody | null;
    if (!body) return;
    const skip = Number(new URL(response.url()).searchParams.get('skip') ?? 0);
    if (skip === 0) this.calIdPortions.clear();
    this.calIdPortions.set(skip, {
      rowIds: formatCalIdRowIds(body),
      countTotal: body.countTotal ?? 0,
    });
  }

  /**
   * Подключает запись порций, которые таблица сама запрашивает у стенда при открытии и прокрутке.
   */
  trackCalIdPortions(): void {
    if (this.trackingCalIdPortions) return;
    this.trackingCalIdPortions = true;
    this.page.on('response', (response) => {
      this.pendingCalIdPortions.push(this.recordCalIdPortion(response));
    });
  }

  /**
   * Собирает порции, отданные стендом таблице, подряд начиная с первой.
   * @returns Test-id строк всех полученных подряд порций и число записей Cal ID из каждой порции.
   */
  async readServedPortions(): Promise<{ rowIds: string[]; totals: number[] }> {
    await Promise.all(this.pendingCalIdPortions);
    const rowIds: string[] = [];
    const totals: number[] = [];
    for (let portion = this.calIdPortions.get(0); portion?.rowIds.length;) {
      rowIds.push(...portion.rowIds);
      totals.push(portion.countTotal);
      portion = this.calIdPortions.get(rowIds.length);
    }
    return { rowIds, totals };
  }

  /**
   * Читает test-id строк, попадающих в видимую область таблицы под закреплённым заголовком.
   * @returns Значения test-id видимых строк сверху вниз.
   */
  readVisibleRowIds(): Promise<string[]> {
    return test.step(`Прочитать видимые строки таблицы [локатор=${this.tableRows}]`, () =>
      this.page.evaluate(() => {
        const header = document.querySelector('app-table-header-row');
        const top = header ? header.getBoundingClientRect().bottom : 0;
        return [...document.querySelectorAll('app-table-body app-table-body-row')]
          .filter((row) => {
            const box = row.getBoundingClientRect();
            return box.bottom > top && box.top < window.innerHeight;
          })
          .map((row) => row.getAttribute('test-id') ?? '');
      }));
  }

  /**
   * Читает test-id всех отрисованных строк таблицы в порядке DOM.
   * @returns Значения test-id строк.
   */
  readRenderedRowIds(): Promise<string[]> {
    return test.step(`Прочитать все строки таблицы [локатор=${this.tableRows}]`, async () =>
      (
        await this.tableRows.evaluateAll((rows) => rows.map((row) => row.getAttribute('test-id')))
      ).map((id) => id ?? ''));
  }

  /**
   * Ожидает, пока прокрутка документа не изменится два кадра подряд.
   */
  async waitForScrollSettled(): Promise<void> {
    await test.step(`Дождаться остановки прокрутки [кадров=${2}]`, () =>
      this.page.waitForFunction(
        () =>
          new Promise<boolean>((resolve) => {
            const before = window.scrollY;
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve(window.scrollY === before)),
            );
          }),
        undefined,
        { timeout: data.listTimeoutMs },
      ));
  }

  /**
   * Открывает стартовую страницу кейса — папку Cal ID на вкладке PUBLIC — и проверяет данные кейса:
   * записей больше, чем помещается в видимой области.
   * @returns Число записей Cal ID из ответа стенда на первый запрос таблицы.
   */
  async openCalIdFolder(): Promise<number> {
    this.trackCalIdPortions();
    const portionListed = this.page.waitForResponse(
      (response) => this.isCalIdPortionResponse(response),
      { timeout: data.listTimeoutMs },
    );
    portionListed.catch(() => undefined);
    await this.openRoute(data.route);
    const first = await test.step(`Дождаться порции [путь=${data.listApi}]`, () => portionListed);
    const body = (await first.json()) as CalIdListBody;
    await this.waitForSlowState(this.tableRows.first(), 'visible');
    const countTotal = body.countTotal ?? 0;
    const visible = await this.readVisibleRowIds();
    if (!visible.length || visible.length >= countTotal)
      throw new Error(
        `Данные кейса: видно ${visible.length} из ${countTotal} записей Cal ID — список не превышает видимую область`,
      );
    return countTotal;
  }

  /**
   * Прокручивает таблицу колесом мыши, записывая видимые строки после каждого поворота, пока в видимой
   * области не побывают и папки, и профили, а таблица не получит нужное число порций (или до конца списка).
   * @param countTotal Число записей Cal ID.
   * @returns Видимые строки до прокрутки и после каждого поворота колеса.
   */
  async scrollTableDown(countTotal: number): Promise<string[][]> {
    const header = await this.page.locator('app-table-header-row').boundingBox();
    const body = await this.page.locator('app-table-body').boundingBox();
    const viewport = this.page.viewportSize();
    if (!header || !body || !viewport) throw new Error('Таблица Cal ID не отображается');
    const pointerY = Math.round((header.y + header.height + viewport.height) / 2);
    await this.performAction(`Навести курсор на таблицу [y=${pointerY}]`, () =>
      this.page.mouse.move(body.x + body.width / 2, pointerY),
    );
    const snapshots = [await this.readVisibleRowIds()];
    for (let turn = 0; turn < data.maxWheelTurns; turn += 1) {
      await this.performAction(`Прокрутить таблицу колесом мыши [сдвиг=${data.wheelStepPx}]`, () =>
        this.page.mouse.wheel(0, data.wheelStepPx),
      );
      await this.waitForScrollSettled();
      const snapshot = await this.readVisibleRowIds();
      snapshots.push(snapshot);
      const seen = snapshots.flat();
      const renderedIds = await this.readRenderedRowIds();
      const rendered = renderedIds.length;
      const isListEnd = rendered >= countTotal && snapshot.includes(renderedIds.at(-1) ?? '');
      const hasBothKinds =
        seen.some((id) => id.startsWith('ecu_folder_id_')) &&
        seen.some((id) => id.startsWith('ecu_profile_id_'));
      if (isListEnd || (hasBothKinds && this.calIdPortions.size >= data.minPortions))
        return snapshots;
      const isAtBottom = await this.page.evaluate(
        () =>
          Math.ceil(window.scrollY + window.innerHeight) >=
          document.documentElement.scrollHeight - 1,
      );
      if (!isAtBottom || rendered >= countTotal) continue;
      // Следующая порция подгружается, когда документ прокручен до конца; на стенде это десятки секунд.
      await test.step(`Дождаться следующей порции строк [после=${rendered}]`, () =>
        this.tableRows.nth(rendered).waitFor({ state: 'attached', timeout: data.listTimeoutMs }));
    }
    throw new Error(`Прокрутка не завершена за ${data.maxWheelTurns} поворотов колеса`);
  }

  /**
   * Выполняет одну попытку: открытие страницы Cal ID, прокрутку и сверку строк с порциями стенда.
   * Список считается неизменным, если все порции сообщили одно и то же число записей Cal ID
   * и ни одна запись не пришла дважды (сдвиг порций при создании или удалении записей чужими прогонами).
   * @returns Снимки видимой области, строки таблицы, порции стенда и признак неизменности списка.
   */
  async scrollCalIdFolder(): Promise<ScrollAttempt> {
    const countTotal = await this.openCalIdFolder();
    const snapshots = await this.scrollTableDown(countTotal);
    const rendered = await this.readRenderedRowIds();
    const { rowIds: served, totals } = await this.readServedPortions();
    const isListStable =
      totals.every((total) => total === countTotal) &&
      new Set(served).size === served.length &&
      served.length === rendered.length;
    return { snapshots, rendered, served, isListStable };
  }

  /**
   * Сценарий AA-900275-001: прокрутка таблицы профилей и папок на странице Cal ID F_SUPERDUTY_1112_67LCA.
   * Если чужие прогоны изменили список во время прокрутки, страница открывается заново.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCalIdContentScroll({
    contentScrollPage: page,
    expectedResult,
  }: CalIdContentScrollFixtures): Promise<void> {
    // Preconditions (стартовая страница) и шаг 1: прокрутить таблицу вниз по вертикали.
    let attempt = await page.scrollCalIdFolder();
    for (let index = 1; index < data.maxAttempts && !attempt.isListStable; index += 1)
      attempt = await page.scrollCalIdFolder();
    const { snapshots, rendered, served } = attempt;
    const appeared = [...new Set(snapshots.flat())];
    const brokenSnapshots = snapshots.filter((snapshot) => {
      const start = rendered.indexOf(snapshot[0] ?? '');
      return start < 0 || snapshot.some((id, offset) => rendered[start + offset] !== id);
    });
    const step = data.expected.nextRowsShown;
    await page.checkMinimum(
      new Set(snapshots.map((snapshot) => snapshot.join())).size,
      2,
      'разных состояний видимой области',
      step,
    );
    await page.checkDeepEqual(
      {
        folders: appeared.some((id) => id.startsWith('ecu_folder_id_')),
        profiles: appeared.some((id) => id.startsWith('ecu_profile_id_')),
      },
      { folders: true, profiles: true },
      'в видимой области появились папки и ECU-профили',
      step,
    );
    await page.checkEqual(
      new Set(rendered).size,
      rendered.length,
      'уникальных строк таблицы',
      step,
    );
    await page.checkDeepEqual(
      rendered,
      served,
      'строки таблицы = порции стенда подряд, без потерь и перестановок',
      step,
    );
    await page.checkDeepEqual(brokenSnapshots, [], 'видимые области вне порядка записей', step);
    await page.checkDeepEqual(
      appeared,
      rendered.slice(0, appeared.length),
      'порядок появления строк в видимой области',
      step,
    );
    await page.checkMinimum(
      appeared.length,
      (snapshots[0]?.length ?? 0) + 1,
      'записей, побывавших в видимой области',
      expectedResult,
    );
  }
}
