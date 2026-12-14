import { test, type Response } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { ECU_PROFILE_CAL_ID_SCROLL as data } from '../testdata/ecuProfileCalIdScroll.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.js';

type CalIdScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCalIdScrollFixtures.js').test>[2]
>[0];

type ProfileTab = 'public' | 'draft';

/** Запись порции списка Cal ID из ответа API портала. */
type CalIdRecord = { value?: { calId?: unknown } };

/** Раздел "ECU Profiles": бесконечная прокрутка таблицы папок Cal ID вкладок PUBLIC и DRAFT. */
export class EcuProfileCalIdScrollPage extends EcuProfileTabCountersPage {
  /** Порции списка Cal ID, которые стенд отдал таблице в этой сессии: вкладка → skip → Cal ID. */
  private readonly servedPortions: Record<ProfileTab, Map<number, string[]>> = {
    public: new Map(),
    draft: new Map(),
  };

  /** Незавершённые разборы ответов списка Cal ID. */
  private readonly pendingPortions: Promise<void>[] = [];

  /**
   * Подключает запись порций списка Cal ID, которые таблица получает от стенда.
   */
  trackServedPortions(): void {
    this.page.on('response', (response) => {
      this.pendingPortions.push(this.recordServedPortion(response));
    });
  }

  /**
   * Запоминает Cal ID одной порции списка вкладки; skip=0 начинает список вкладки заново.
   * @param response Ответ стенда на любой запрос страницы.
   */
  async recordServedPortion(response: Response): Promise<void> {
    const url = new URL(response.url());
    const tab = (['public', 'draft'] as const).find(
      (name) => url.pathname.toLowerCase() === tabData.api[name].toLowerCase(),
    );
    if (!tab || response.request().method() !== 'GET' || !response.ok()) return;
    const skip = Number(url.searchParams.get('skip') ?? '0');
    const body = (await response.json().catch(() => null)) as { records?: CalIdRecord[] } | null;
    if (!Array.isArray(body?.records)) return;
    if (skip === 0) this.servedPortions[tab].clear();
    this.servedPortions[tab].set(
      skip,
      body.records.map((record) => String(record.value?.calId ?? '')),
    );
  }

  /**
   * Собирает Cal ID, отданные стендом таблице вкладки, подряд начиная с первой порции.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Cal ID всех полученных подряд порций в порядке ответа стенда.
   */
  async readServedCalIds(tab: ProfileTab): Promise<string[]> {
    await Promise.all(this.pendingPortions);
    const calIds: string[] = [];
    for (let portion = this.servedPortions[tab].get(0); portion?.length;) {
      calIds.push(...portion);
      portion = this.servedPortions[tab].get(calIds.length);
    }
    return calIds;
  }

  /**
   * Дожидается, пока таблица открытой вкладки покажет ровно первую порцию этой вкладки:
   * до перерисовки в ней могут оставаться строки прежней вкладки.
   * @param tab Открытая вкладка.
   */
  async waitForFirstPortion(tab: ProfileTab): Promise<void> {
    await test.step(`Дождаться первой порции строк Cal ID [вкладка=${tab}]`, async () => {
      await expect(async () => {
        const served = await this.readServedCalIds(tab);
        const shown = await this.calIdRows.locator('.calid-name').allTextContents();
        expect(served.length).toBeGreaterThan(0);
        expect(shown.map((text) => text.trim())).toEqual(served);
      }).toPass({ timeout: data.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Читает индекс последней строки Cal ID, попадающей в видимую область окна.
   * @returns Индекс строки в таблице или -1, если ни одна строка не видна.
   */
  async readLastVisibleRowIndex(): Promise<number> {
    return test.step(`Прочитать последнюю строку Cal ID в видимой области [локатор=${this.calIdRows}]`, async () =>
      this.calIdRows.evaluateAll((rows) =>
        rows.reduce((last, row, index) => {
          const box = row.getBoundingClientRect();
          return box.height > 0 && box.bottom > 0 && box.top < window.innerHeight ? index : last;
        }, -1),
      ));
  }

  /**
   * Проверяет данные кейса: загруженный список Cal ID не помещается в видимую область.
   * @param tab Открытая вкладка.
   * @returns Индекс последней видимой строки до прокрутки.
   */
  async readOverflowingRowIndex(tab: ProfileTab): Promise<number> {
    const lastVisible = await this.readLastVisibleRowIndex();
    const loaded = await this.calIdRows.count();
    if (lastVisible < 0 || lastVisible >= loaded - 1)
      throw new Error(
        `Данные кейса: на вкладке ${tab} видны строки до ${lastVisible} из ${loaded} — список не превышает видимую область`,
      );
    return lastVisible;
  }

  /**
   * Прокручивает таблицу колесом мыши, пока бесконечная прокрутка не подгрузит следующую порцию.
   * @param tab Открытая вкладка.
   * @param lastVisible Индекс последней видимой строки до прокрутки.
   */
  async scrollTableDown(tab: ProfileTab, lastVisible: number): Promise<void> {
    const loaded = await this.calIdRows.count();
    // Колесо прокручивает документ под указателем: ставим его на уже видимую строку, чтобы
    // наведение само не сдвигало страницу.
    await this.hover(this.calIdRows.nth(lastVisible));
    await test.step(`Прокрутить таблицу Cal ID вниз [вкладка=${tab}, загружено=${loaded}, шаг=${data.wheelStepPx}]`, async () => {
      await expect(async () => {
        await this.page.mouse.wheel(0, data.wheelStepPx);
        await expect
          .poll(() => this.calIdRows.count(), { timeout: data.scrollWaitMs })
          .toBeGreaterThan(loaded);
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Читает первые Cal ID вкладки отдельным запросом к API портала, независимо от порций таблицы.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param count Сколько Cal ID нужно (не больше одной порции API).
   * @returns Cal ID в порядке сортировки таблицы по умолчанию.
   */
  async readReferenceCalIds(tab: ProfileTab, count: number): Promise<string[]> {
    return test.step(`Прочитать эталонные Cal ID через API [вкладка=${tab}, количество=${count}]`, async () => {
      const url = new URL(
        `${tabData.api[tab]}?${data.listQuery}&skip=0&take=${count}`,
        this.page.url(),
      );
      const response = await this.page.request.get(url.href, { timeout: data.loadTimeoutMs });
      if (!response.ok())
        throw new Error(`Список Cal ID вкладки ${tab} не прочитан: ${response.status()}`);
      const body = (await response.json()) as { records?: CalIdRecord[] };
      if (!Array.isArray(body.records))
        throw new Error(`Список Cal ID вкладки ${tab}: неожиданный ответ API`);
      return body.records.map((record) => String(record.value?.calId ?? ''));
    });
  }

  /**
   * Проверяет, что таблица показывает все полученные от стенда порции подряд, без потерь и
   * лишних строк, в порядке независимого запроса к API.
   * @param tab Открытая вкладка.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkShownCalIds(tab: ProfileTab, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить Cal ID таблицы по порциям стенда и API [вкладка=${tab}]`,
      async () => {
        const shown = (await this.calIdRows.locator('.calid-name').allTextContents()).map((text) =>
          text.trim(),
        );
        expect(shown, `Cal ID таблицы вкладки ${tab} и полученные порции`).toEqual(
          await this.readServedCalIds(tab),
        );
        expect(shown, `Cal ID таблицы вкладки ${tab} и независимый запрос API`).toEqual(
          await this.readReferenceCalIds(tab, shown.length),
        );
      },
      expectedResult,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A и стартовая страница "ECU Profiles" (PUBLIC)
   * с первой порцией папок Cal ID, которая не помещается в видимую область.
   */
  async prepareCase(): Promise<void> {
    this.trackServedPortions();
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    await this.waitForFirstPortion('public');
    await this.readOverflowingRowIndex('public');
  }

  /**
   * Сценарий AA-900256-001: прокрутка таблицы на "PUBLIC (N)" показывает следующие папки Cal ID
   * в исходном порядке; "DRAFT (M)" открывается, и её прокрутка показывает следующие папки
   * без потери и дублирования.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCalIdScroll({
    calIdScrollPage: page,
    expectedResult,
  }: CalIdScrollFixtures): Promise<void> {
    // Шаг 1: прокрутка таблицы вниз на вкладке "PUBLIC (N)".
    const publicBefore = await page.readCalIds();
    const publicLastVisible = await page.readOverflowingRowIndex('public');
    await page.scrollTableDown('public', publicLastVisible);
    await page.checkMinimum(
      await page.readLastVisibleRowIndex(),
      publicLastVisible + 1,
      'индекс последней видимой строки Cal ID вкладки PUBLIC',
      data.expected.publicScrolled,
    );
    const publicAfter = await page.readCalIds();
    await page.checkDeepEqual(
      publicAfter.slice(0, publicBefore.length),
      publicBefore,
      'Cal ID вкладки PUBLIC, показанные до прокрутки',
      data.expected.publicScrolled,
    );
    await page.checkShownCalIds('public', data.expected.publicScrolled);

    // Шаг 2: вкладка "DRAFT (M)".
    await page.openTab(page.getTab('draft'), 'draft');
    await page.checkAttribute(
      page.activeTab,
      'href',
      tabData.routes.draft,
      {},
      data.expected.draftOpened,
    );
    await page.checkText(page.activeTab, tabData.tabText.draft, data.expected.draftOpened);

    // Шаг 3: прокрутка таблицы вниз на вкладке "DRAFT (M)".
    await page.waitForFirstPortion('draft');
    const draftLastVisible = await page.readOverflowingRowIndex('draft');
    const draftBefore = await page.readCalIds();
    await page.scrollTableDown('draft', draftLastVisible);
    await page.checkMinimum(
      await page.readLastVisibleRowIndex(),
      draftLastVisible + 1,
      'индекс последней видимой строки Cal ID вкладки DRAFT',
      data.expected.draftScrolled,
    );
    await page.checkShownCalIds('draft', data.expected.draftScrolled);
    const draftAfter = await page.readCalIds();
    await page.checkDeepEqual(
      draftAfter.slice(0, draftBefore.length),
      draftBefore,
      'Cal ID вкладки DRAFT, показанные до прокрутки',
      data.expected.draftScrolled,
    );
    await page.checkEqual(
      new Set(draftAfter).size,
      draftAfter.length,
      'число уникальных Cal ID вкладки DRAFT',
      expectedResult,
    );
  }
}
