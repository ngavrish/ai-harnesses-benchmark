import { test, type Locator } from '@playwright/test';
import {
  CAL_ID_SHARE_BREADCRUMBS as data,
  type CalIdShareCrumbPage,
} from '../testdata/calIdShareBreadcrumbs.js';
import { CAL_ID_SHARE_SCREEN as screen } from '../testdata/calIdShareScreen.js';
import { SHARED_BY_ME_TECHNICIAN_SHARES as shares } from '../testdata/sharedByMeTechnicianShares.js';
import { CalIdShareScreenPage } from './CalIdShareScreenPage.js';

type CalIdShareBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/calIdShareBreadcrumbsFixtures.js').test>[2]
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

/** Экран отдельной шары Cal ID техника B во вкладке "SHARED BY ME" и его хлебные крошки. */
export class CalIdShareBreadcrumbsPage extends CalIdShareScreenPage {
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
   * Находит последнюю крошку с указанным названием (текущая страница).
   * @param title Название текущей страницы.
   * @returns Локатор последней крошки.
   */
  findLastBreadcrumb(title: string): Locator {
    return this.lastBreadcrumb.filter({ hasText: formatExactPattern(title) });
  }

  /**
   * Возвращает страницы шар, которые называют крошки экрана отдельной шары, от ближайшей к дальней.
   * @returns Страницы крошек кейса.
   */
  getCrumbPages(): CalIdShareCrumbPage[] {
    return data.buildCrumbPages(shares.technicianBName, this.getTechnicianRecord().companyId);
  }

  /**
   * Открывает экран отдельной шары Cal ID кейса: запись техника B (если открыт список "SHARED BY ME") → Cal ID.
   */
  async openCalIdShareScreen(): Promise<void> {
    if (await this.technicianNameCell.isVisible()) await this.openTechnicianShares();
    await this.waitForCalIdCell();
    const opened = await this.openCalIdShare();
    await test.step(`Дождаться хлебных крошек экрана отдельной шары [cal_id=${screen.calId}]`, async () => {
      if (opened.status !== 200)
        throw new Error(`Экран отдельной шары не загрузился: HTTP ${opened.status}`);
      // Крошки отрисовываются позже ответа: последняя крошка — Cal ID открытой шары.
      await this.findLastBreadcrumb(screen.calId).waitFor({ timeout: data.loadTimeoutMs });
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
   * Нажимает хлебную крошку и ждёт запроса загрузки страницы, которую она называет.
   * @param crumbPage Страница крошки.
   * @returns HTTP статус запроса страницы.
   */
  async openBreadcrumb(crumbPage: CalIdShareCrumbPage): Promise<number> {
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос страницы.
    const pageLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === crumbPage.api,
      { timeout: data.loadTimeoutMs },
    );
    const [response] = await Promise.all([
      pageLoaded,
      this.click(this.findBreadcrumbLink(crumbPage.title)),
    ]);
    return test.step(`Дождаться страницы крошки [крошка=${crumbPage.title}]`, async () => {
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      return response.status();
    });
  }

  /**
   * Сценарий AA-900846-001: запись техника B → Cal ID → каждая хлебная крошка открывает названную в ней страницу.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBreadcrumbs({
    calIdShareBreadcrumbsPage: page,
    expectedResult,
  }: CalIdShareBreadcrumbsFixtures): Promise<void> {
    const crumbPages = page.getCrumbPages();
    const sharedByMeRoute = shares.routes.sharedByMe;

    // Шаг 1: запись техника B → Cal ID F_SUPERDUTY_1112_67LCA — экран отдельной шары.
    await page.openTechnicianShares();
    await page.openCalIdShareScreen();
    const titles = await page.readBreadcrumbTitles();

    // 2.1: на экране отдельной шары крошки предыдущих страниц называют страницы шар, начиная с ближайшей.
    await page.checkDeepEqual(
      titles,
      crumbPages.map((crumbPage) => crumbPage.title),
      'названия хлебных крошек экрана отдельной шары (от ближайшей)',
      expectedResult,
    );

    // Шаг 2: крошки по очереди, начиная с ближайшей; перед следующей — возврат на экран отдельной шары.
    const openedRoutes: string[] = [];
    for (const [index, crumbPage] of crumbPages.entries()) {
      if (index > 0) await page.openCalIdShareScreen();
      const status = await page.openBreadcrumb(crumbPage);

      // 2.1: крошка открыла страницу шары, названную в ней.
      await page.checkEqual(
        status,
        200,
        `HTTP статус страницы "${crumbPage.title}"`,
        expectedResult,
      );
      await page.checkUrl(
        page.page,
        new RegExp(`${formatPatternText(crumbPage.route)}(\\?|$)`),
        {},
        expectedResult,
      );
      if (crumbPage.route === sharedByMeRoute) {
        // 2.1: вкладка "SHARED BY ME" страницы "Sharing To Techs" со строкой техника B.
        await page.checkVisibility(page.activeSharedByMeTab, expectedResult);
        await page.checkVisibility(page.technicianNameCell, expectedResult);
      } else {
        // 2.1: экран списка шар с техником B — его имя в последней крошке и список Cal ID шар.
        await page.checkVisibility(page.findLastBreadcrumb(crumbPage.title), expectedResult);
        await page.checkVisibility(page.calIdCell, expectedResult);
      }
      openedRoutes.push(new URL(page.page.url()).pathname);
    }

    // 2.1: каждая нажатая крошка привела на свою страницу.
    await page.checkDeepEqual(
      openedRoutes,
      crumbPages.map((crumbPage) => crumbPage.route),
      'страницы, открытые хлебными крошками',
      expectedResult,
    );
  }
}
