import { expect, test, type Locator } from '@playwright/test';
import { ECU_PROFILE_TAB_COUNTERS as data } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type TabCountersFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileTabCountersFixtures.js').test>[2]
>[0];

type ProfileTab = 'public' | 'draft';

/** Значения столбца "ECU Profiles", записанные на одной вкладке до шага 1. */
type RecordedTab = { calIds: string[]; counts: number[]; sum: number };

/** Раздел "ECU Profiles": вкладки PUBLIC/DRAFT, таблица папок Cal ID и счётчики вкладок. */
export class EcuProfileTabCountersPage extends EcuProfileBinaryDownloadPage {
  private recorded?: Record<ProfileTab, RecordedTab>;

  /**
   * Находит пункт бокового меню по адресу раздела.
   * @param path Адрес раздела в атрибуте href.
   * @returns Локатор ссылки бокового меню.
   */
  getSidebarLink(path: string): Locator {
    return this.page.locator(`a.sidebar-item[href="${path}"]`);
  }

  /**
   * Находит вкладку раздела "ECU Profiles".
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Локатор ссылки вкладки.
   */
  getTab(tab: ProfileTab): Locator {
    return this.page.locator(`a.tab[href="${data.routes[tab]}"]`);
  }

  /**
   * Находит активную вкладку раздела "ECU Profiles".
   * @returns Локатор активной ссылки вкладки.
   */
  get activeTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит строки папок Cal ID в таблице текущей вкладки.
   * @returns Локатор строк таблицы с test-id cal_id_*.
   */
  get calIdRows(): Locator {
    return this.page.locator('app-table-body-row[test-id^="cal_id_"]');
  }

  /**
   * Находит значки папок в строках Cal ID.
   * @returns Локатор значков папок.
   */
  get folderIcons(): Locator {
    return this.calIdRows.locator('img[src*="folder-icon"]');
  }

  /**
   * Находит названия столбцов таблицы.
   * @returns Локатор подписей заголовков таблицы.
   */
  get headerNames(): Locator {
    return this.page.locator('app-table-header-cell .cell-name');
  }

  /**
   * Находит видимый спиннер загрузки, перехватывающий клики.
   * @returns Локатор первого видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Возвращает значения столбца "ECU Profiles", записанные при подготовке.
   * @returns Записанные Cal ID, значения и суммы обеих вкладок.
   */
  get recordedTabs(): Record<ProfileTab, RecordedTab> {
    if (!this.recorded) throw new Error('Значения вкладок не записаны: подготовка не выполнена');
    return this.recorded;
  }

  /**
   * Дождаться загрузки страницы "Customers": список клиентов, глобальная загрузка и спиннер.
   * @param customersLoaded Ожидание ответа списка клиентов, подключённое до перехода.
   */
  async waitForCustomers(customersLoaded: Promise<unknown>): Promise<void> {
    await test.step(`Дождаться загрузки страницы Customers [путь=${data.routes.customers}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.customers}(\\?|$)`), {
        timeout: data.loadTimeoutMs,
      });
      await customersLoaded;
      // До загрузки данных пользователя body держит класс global-loading и боковое меню скрыто.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Подключает ожидание ответа списка клиентов до действия, которое его запрашивает.
   * @returns Ожидание ответа списка клиентов.
   */
  waitForCustomerList(): Promise<unknown> {
    const pending = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.customerList,
      // Слушатель ставится до входа: открытие формы и вход ждут до 60 с каждый.
      { timeout: data.customerListTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Нажимает ссылку, открывающую вкладку, и дожидается первой страницы списка и активной вкладки.
   * @param trigger Пункт бокового меню или ссылка вкладки.
   * @param tab Вкладка, которая должна открыться.
   * @returns Число папок Cal ID вкладки (countTotal из ответа списка).
   */
  async openTab(trigger: Locator, tab: ProfileTab): Promise<number> {
    const listResponse = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        const skip = url.searchParams.get('skip');
        return (
          response.request().method() === 'GET' &&
          url.pathname.toLowerCase() === data.api[tab].toLowerCase() &&
          (skip === null || skip === '0')
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    listResponse.catch(() => undefined);
    await this.click(trigger);
    return test.step(`Дождаться списка Cal ID вкладки [вкладка=${tab}]`, async () => {
      const response = await listResponse;
      if (!response.ok())
        throw new Error(`Список вкладки ${tab} не загрузился: ${response.status()}`);
      const body = (await response.json()) as { countTotal?: unknown };
      if (typeof body.countTotal !== 'number' || !Number.isInteger(body.countTotal))
        throw new Error(`В ответе списка вкладки ${tab} нет числового countTotal`);
      // Активную вкладку здесь не ждём: это проверки 1.1/2.1/3.1, а не подготовка.
      if (body.countTotal > 0)
        await this.calIdRows.first().waitFor({ timeout: data.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      return body.countTotal;
    });
  }

  /**
   * Прокручивает таблицу, пока бесконечная прокрутка не подгрузит все папки Cal ID вкладки.
   * @param total Число папок вкладки из ответа списка (countTotal).
   */
  async scrollToLoadAllRows(total: number): Promise<void> {
    for (
      let loaded = await this.calIdRows.count();
      loaded < total;
      loaded = await this.calIdRows.count()
    ) {
      await test.step(`Прокрутить список Cal ID [загружено=${loaded}, всего=${total}]`, async () => {
        await expect(async () => {
          const lastRow = this.calIdRows.last();
          await lastRow.scrollIntoViewIfNeeded();
          const box = await lastRow.boundingBox();
          if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          await expect(this.calIdRows).not.toHaveCount(loaded, { timeout: data.scrollWaitMs });
        }).toPass({ timeout: data.loadTimeoutMs });
      });
    }
  }

  /**
   * Читает Cal ID всех загруженных строк таблицы.
   * @returns Названия папок Cal ID в порядке строк.
   */
  async readCalIds(): Promise<string[]> {
    return test.step(`Прочитать Cal ID таблицы [локатор=${this.calIdRows}]`, async () =>
      (await this.calIdRows.locator('.calid-name').allTextContents()).map((text) => text.trim()));
  }

  /**
   * Читает непустые названия столбцов таблицы.
   * @returns Названия столбцов в порядке отображения.
   */
  async readHeaders(): Promise<string[]> {
    return test.step(`Прочитать столбцы таблицы [локатор=${this.headerNames}]`, async () => {
      // Первая ячейка заголовка (столбец значка папки) пустая и скрыта: ждём первую с текстом.
      await this.headerNames
        .filter({ hasText: /\S/ })
        .first()
        .waitFor({ timeout: data.loadTimeoutMs });
      return (await this.headerNames.allTextContents())
        .map((text) => text.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
    });
  }

  /**
   * Формирует шаблон текста вкладки с конкретным значением счётчика.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param count Ожидаемое значение N или M.
   * @returns Регулярное выражение текста вкладки (без учёта регистра: заглавными его делает CSS).
   */
  static formatTabText(tab: ProfileTab, count: number): RegExp {
    return new RegExp(`^\\s*${tab} \\(${count}\\)\\s*$`, 'i');
  }

  /**
   * Записывает значения столбца "ECU Profiles" всех загруженных папок Cal ID и их сумму.
   * @param tab Открытая вкладка.
   * @returns Cal ID, значения столбца и их сумма.
   */
  async recordProfilesColumn(tab: ProfileTab): Promise<RecordedTab> {
    return test.step(`Запомнить столбец ECU Profiles [вкладка=${tab}]`, async () => {
      const calIds = await this.readCalIds();
      const counts = await this.readProfileCounts();
      if (counts.length !== calIds.length)
        throw new Error(`Строк Cal ID ${calIds.length}, значений ECU Profiles ${counts.length}`);
      return { calIds, counts, sum: counts.reduce((total, count) => total + count, 0) };
    });
  }

  /**
   * Читает значения столбца "ECU Profiles" всех загруженных строк таблицы.
   * @returns Числа профилей в порядке строк.
   */
  async readProfileCounts(): Promise<number[]> {
    return test.step(`Прочитать столбец ECU Profiles [локатор=${this.calIdRows}]`, async () => {
      const texts = await this.calIdRows.locator('.profiles-count').allTextContents();
      return texts.map((text) => {
        const match = data.profilesCount.exec(text.replace(/\s+/g, ' ').trim());
        if (!match) throw new Error(`Значение ECU Profiles не распознано: "${text}"`);
        return Number(match[1]);
      });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, запись столбца "ECU Profiles" обеих вкладок
   * и возврат на страницу "Customers".
   */
  async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);

    const publicTotal = await this.openTab(this.getSidebarLink(data.routes.public), 'public');
    await this.scrollToLoadAllRows(publicTotal);
    const publicTab = await this.recordProfilesColumn('public');
    const missing = data.requiredPublicCalIds.filter((calId) => !publicTab.calIds.includes(calId));
    if (missing.length)
      throw new Error(`Подготовка: на вкладке PUBLIC нет папок ${missing.join(', ')}`);

    const draftTotal = await this.openTab(this.getTab('draft'), 'draft');
    await this.scrollToLoadAllRows(draftTotal);
    const draftTab = await this.recordProfilesColumn('draft');
    this.recorded = { public: publicTab, draft: draftTab };

    const customersReloaded = this.waitForCustomerList();
    await this.click(this.getSidebarLink(data.routes.customers));
    await this.waitForCustomers(customersReloaded);
  }

  /**
   * Открывает вкладку, подгружает все папки Cal ID и записывает столбец "ECU Profiles" так, чтобы счётчик
   * вкладки и столбец относились к одному состоянию стенда. Параллельные тесты техника A создают и удаляют
   * профили; если между ответом счётчика и ответом списка число профилей изменилось, вкладка открывается
   * заново (через соседнюю вкладку), не более трёх раз.
   * @param trigger Пункт бокового меню или ссылка вкладки.
   * @param tab Открываемая вкладка.
   * @returns Число папок Cal ID вкладки и записанный столбец.
   */
  async readSyncedTab(
    trigger: Locator,
    tab: ProfileTab,
  ): Promise<{ total: number; column: RecordedTab }> {
    const other: ProfileTab = tab === 'public' ? 'draft' : 'public';
    let link = trigger;
    for (let attempt = 1; ; attempt += 1) {
      const total = await this.openTab(link, tab);
      await this.scrollToLoadAllRows(total);
      const column = await this.recordProfilesColumn(tab);
      const counter = await test.step(`Прочитать счётчик вкладки [вкладка=${tab}]`, () =>
        this.activeTab.textContent());
      if (
        attempt >= 3 ||
        EcuProfileTabCountersPage.formatTabText(tab, column.sum).test(counter ?? '')
      )
        return { total, column };
      await this.openTab(this.getTab(other), other);
      link = this.getTab(tab);
    }
  }

  /**
   * Сценарий AA-900254-001: "ECU Profiles" открывает PUBLIC (N), затем DRAFT (M) и снова PUBLIC (N);
   * счётчик каждой вкладки равен сумме столбца "ECU Profiles" её папок Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTabCounters({
    tabCountersPage: page,
    expectedResult,
  }: TabCountersFixtures): Promise<void> {
    // Шаг 1: раздел "ECU Profiles" в боковом меню.
    const publicTab = await page.readSyncedTab(page.getSidebarLink(data.routes.public), 'public');
    await page.checkAttribute(
      page.activeTab,
      'href',
      data.routes.public,
      {},
      data.expected.publicOpened,
    );
    await page.checkText(page.activeTab, data.tabText.public, data.expected.publicOpened);
    await page.checkText(
      page.activeTab,
      EcuProfileTabCountersPage.formatTabText('public', publicTab.column.sum),
      data.expected.publicCount,
    );
    await page.checkDeepEqual(
      await page.readHeaders(),
      data.headers,
      'столбцы таблицы PUBLIC',
      data.expected.publicTable,
    );
    await page.checkElementCount(page.calIdRows, publicTab.total, data.expected.publicTable);
    await page.checkElementCount(page.folderIcons, publicTab.total, data.expected.publicTable);
    await page.checkDeepEqual(
      data.requiredPublicCalIds.filter((calId) => publicTab.column.calIds.includes(calId)),
      data.requiredPublicCalIds,
      'Cal ID вкладки PUBLIC',
      data.expected.publicTable,
    );

    // Шаг 2: вкладка "DRAFT (M)".
    const draftTab = await page.readSyncedTab(page.getTab('draft'), 'draft');
    await page.checkAttribute(
      page.activeTab,
      'href',
      data.routes.draft,
      {},
      data.expected.draftOpened,
    );
    await page.checkText(page.activeTab, data.tabText.draft, data.expected.draftOpened);
    await page.checkText(
      page.activeTab,
      EcuProfileTabCountersPage.formatTabText('draft', draftTab.column.sum),
      data.expected.draftOpened,
    );
    await page.checkDeepEqual(
      await page.readHeaders(),
      data.headers,
      'столбцы таблицы DRAFT',
      data.expected.draftTable,
    );
    await page.checkElementCount(page.calIdRows, draftTab.total, data.expected.draftTable);

    // Шаг 3: снова вкладка "PUBLIC (N)".
    const publicAgain = await page.readSyncedTab(page.getTab('public'), 'public');
    await page.checkAttribute(
      page.activeTab,
      'href',
      data.routes.public,
      {},
      data.expected.publicAgain,
    );
    await page.checkText(
      page.activeTab,
      EcuProfileTabCountersPage.formatTabText('public', publicAgain.column.sum),
      expectedResult,
    );
  }
}
