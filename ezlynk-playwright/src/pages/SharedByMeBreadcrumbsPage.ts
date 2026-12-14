import { test, type Locator } from '@playwright/test';
import { SHARED_BY_ME_BREADCRUMBS as data } from '../testdata/sharedByMeBreadcrumbs.js';
import { SHARED_BY_ME_TECHNICIAN_SHARES as shares } from '../testdata/sharedByMeTechnicianShares.js';
import { SharedByMeTechnicianSharesPage } from './SharedByMeTechnicianSharesPage.js';

type SharedByMeBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedByMeBreadcrumbsFixtures.js').test>[2]
>[0];

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatPatternText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${formatPatternText(text)}\\s*$`);
}

/** Экран списка шар с техником B во вкладке "SHARED BY ME" и его хлебные крошки. */
export class SharedByMeBreadcrumbsPage extends SharedByMeTechnicianSharesPage {
  /**
   * Находит хлебные крошки-ссылки на предыдущие страницы (без последней крошки текущей страницы).
   * @returns Локатор ссылок крошек.
   */
  get breadcrumbLinks(): Locator {
    return this.page.locator('app-breadcrumbs a.breadcrumb-item');
  }

  /**
   * Находит хлебную крошку-ссылку по её названию.
   * @param title Название крошки.
   * @returns Локатор ссылки крошки.
   */
  findBreadcrumbLink(title: string): Locator {
    return this.breadcrumbLinks.filter({
      has: this.page.locator('.item-title', { hasText: formatExactPattern(title) }),
    });
  }

  /**
   * Находит активную вкладку страницы шар с указанным адресом.
   * @param route Путь вкладки.
   * @returns Локатор активной вкладки.
   */
  findActiveTab(route: string): Locator {
    return this.page.locator(`app-routed-tab a.tab.active[href="${route}"]`);
  }

  /**
   * Открывает экран списка шар с техником B через его запись и ждёт отрисовки хлебных крошек.
   */
  async openTechnicianSharesScreen(): Promise<void> {
    await this.openTechnicianShares();
    await test.step(`Дождаться хлебных крошек списка шар [техник=${shares.technicianBName}]`, async () => {
      // Крошки отрисовываются позже ответа списка: последняя крошка — имя техника B.
      await this.lastBreadcrumb
        .filter({ hasText: formatExactPattern(shares.technicianBName) })
        .waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Читает названия хлебных крошек-ссылок, начиная с ближайшей к текущей странице.
   * @returns Названия крошек без пробелов по краям.
   */
  readBreadcrumbTitles(): Promise<string[]> {
    return test.step(`Прочитать хлебные крошки [локатор=${this.breadcrumbLinks}]`, async () =>
      (await this.breadcrumbLinks.locator('.item-title').allTextContents())
        .map((text) => text.trim())
        .reverse());
  }

  /**
   * Нажимает хлебную крошку и ждёт загрузки списка "SHARED BY ME".
   * @param title Название крошки.
   */
  async openBreadcrumb(title: string): Promise<void> {
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос списка.
    const listLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.sharedByMeList,
      { timeout: data.loadTimeoutMs },
    );
    const [listResponse] = await Promise.all([
      listLoaded,
      this.click(this.findBreadcrumbLink(title)),
    ]);
    await test.step(`Дождаться страницы крошки [крошка=${title}]`, async () => {
      if (!listResponse.ok())
        throw new Error(`Список SHARED BY ME не загрузился: HTTP ${listResponse.status()}`);
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Возвращает страницу шар, которую называет крошка.
   * @param title Название крошки.
   * @returns Путь страницы или undefined, если кейс такую страницу не описывает.
   */
  readSharePageRoute(title: string): string | undefined {
    return data.sharePages.find((sharePage) => sharePage.title === title)?.route;
  }

  /**
   * Сценарий AA-900838-001: экран списка шар с техником B → каждая хлебная крошка открывает названную в ней страницу.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBreadcrumbs({
    sharedByMeBreadcrumbsPage: page,
    expectedResult,
  }: SharedByMeBreadcrumbsFixtures): Promise<void> {
    // Шаг 1: запись техника B — экран списка шар с техником B; Cal ID не открываются.
    await page.openTechnicianSharesScreen();
    const titles = await page.readBreadcrumbTitles();

    // 2.1: на экране есть крошки предыдущих страниц, и каждая называет страницу шары.
    await page.checkDeepEqual(
      [...titles].sort(),
      data.sharePages.map((sharePage) => sharePage.title).sort(),
      'названия хлебных крошек списка шар техника B',
      expectedResult,
    );

    // Шаг 2: крошки по очереди, начиная с ближайшей; перед следующей — возврат через запись техника B.
    const openedRoutes: string[] = [];
    for (const [index, title] of titles.entries()) {
      if (index > 0) await page.openTechnicianSharesScreen();
      await page.openBreadcrumb(title);
      const route = page.readSharePageRoute(title) ?? title;
      // 2.1: открыта страница шары из крошки — вкладка "SHARED BY ME" страницы "Sharing To Techs".
      await page.checkUrl(
        page.page,
        new RegExp(`${formatPatternText(route)}(\\?|$)`),
        {},
        expectedResult,
      );
      await page.checkVisibility(page.findActiveTab(route), expectedResult);
      await page.checkVisibility(page.technicianNameCell, expectedResult);
      openedRoutes.push(new URL(page.page.url()).pathname);
    }

    // 2.1: каждая нажатая крошка привела на свою страницу.
    await page.checkDeepEqual(
      openedRoutes,
      titles.map((title) => page.readSharePageRoute(title)),
      'страницы, открытые хлебными крошками',
      expectedResult,
    );
  }
}
