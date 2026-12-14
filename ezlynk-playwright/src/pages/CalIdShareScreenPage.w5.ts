import { test, type Locator } from '@playwright/test';
import { CAL_ID_SHARE_SCREEN as data } from '../testdata/calIdShareScreen.js';
import { SHARED_BY_ME_TECHNICIAN_SHARES as shares } from '../testdata/sharedByMeTechnicianShares.w5.js';
import { SharedByMeTechnicianSharesPage } from './SharedByMeTechnicianSharesPage.w5.js';

type CalIdShareScreenFixtures = Parameters<
  Parameters<typeof import('../testdata/calIdShareScreenFixtures.w5.js').test>[2]
>[0];

/** Открытый экран отдельной шары: параметры запроса деталей и ответ стенда. */
type CalIdShareScreen = {
  status: number;
  shareId: string | null;
  shareType: string | null;
  recipientId: number | undefined;
  recipientEmail: string;
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Список шар техника B во вкладке "SHARED BY ME" и экран отдельной шары Cal ID. */
export class CalIdShareScreenPage extends SharedByMeTechnicianSharesPage {
  /**
   * Находит ячейку Cal ID кейса в списке шар техника B.
   * @returns Локатор ячейки Cal ID.
   */
  get calIdCell(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row .calid')
      .filter({ hasText: formatExactPattern(data.calId) });
  }

  /**
   * Находит список шар Cal ID техника B.
   * @returns Локатор списка.
   */
  get calIdList(): Locator {
    return this.page.locator('app-sharing-cal-id-list');
  }

  /**
   * Находит строки рейт-тегов на экране отдельной шары.
   * @returns Локатор строк таблицы.
   */
  get shareRateRows(): Locator {
    return this.page.locator('app-sharing-profiles-list app-table-body-row');
  }

  /**
   * Ждёт строку Cal ID кейса в списке шар техника B; её отсутствие — невыполненное предусловие.
   */
  async waitForCalIdCell(): Promise<void> {
    await test.step(`Дождаться строки Cal ID в списке шар техника B [cal_id=${data.calId}]`, async () => {
      if (!this.getTechnicianShares().records.some((record) => record.name === data.calId))
        throw new Error(`Предусловие не выполнено: у техника B нет шары Cal ID ${data.calId}`);
      await this.calIdCell.waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Шаг 1: нажимает Cal ID кейса и ждёт запроса деталей отдельной шары.
   * @returns Параметры запроса и получатель из ответа стенда.
   */
  async openCalIdShare(): Promise<CalIdShareScreen> {
    const path = data.api.buildCalIdShare(this.getTechnicianRecord().companyId);
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос деталей шары.
    const detailsLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === path,
      { timeout: data.loadTimeoutMs },
    );
    const [response] = await Promise.all([detailsLoaded, this.click(this.calIdCell)]);
    return test.step(`Дождаться экрана отдельной шары [api=${path}]`, async () => {
      const url = new URL(response.url());
      const body = response.ok()
        ? ((await response.json()) as { companyInfo?: { id: number; email: string } })
        : {};
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      return {
        status: response.status(),
        shareId: url.searchParams.get('id'),
        shareType: url.searchParams.get('type'),
        recipientId: body.companyInfo?.id,
        recipientEmail: body.companyInfo?.email ?? '',
      };
    });
  }

  /**
   * Сценарий AA-900845-001: список шар техника B → Cal ID F_SUPERDUTY_1112_67LCA → экран отдельной шары.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCalIdShareScreen({
    calIdShareScreenPage: page,
    expectedResult,
  }: CalIdShareScreenFixtures): Promise<void> {
    const { companyId } = page.getTechnicianRecord();
    const share = page.getTechnicianShares().records.find((record) => record.name === data.calId);
    if (!share) throw new Error(`Шара Cal ID ${data.calId} не прочитана`);

    // Шаг 1: Cal ID F_SUPERDUTY_1112_67LCA в записи списка.
    const screen = await page.openCalIdShare();

    // 1.1: открыт экран отдельной шары — адрес шары нажатого Cal ID техника B.
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.buildCalIdShare(companyId)}\\?(?=.*\\bid=${share.id}\\b)`),
      {},
      expectedResult,
    );
    // 1.1: стенд загрузил именно шару нажатой строки для получателя B.
    await page.checkEqual(screen.status, 200, 'HTTP статус деталей шары', expectedResult);
    await page.checkEqual(screen.shareId, String(share.id), 'id открытой шары', expectedResult);
    await page.checkEqual(
      screen.shareType,
      String(share.type),
      'type открытой шары',
      expectedResult,
    );
    await page.checkEqual(
      screen.recipientId,
      companyId,
      'Id компании получателя шары',
      expectedResult,
    );
    // Сравнивается признак совпадения, чтобы Email из окружения не попал в название шага отчёта.
    await page.checkEqual(
      screen.recipientEmail.toLowerCase() === shares.readTechnicianBEmail().toLowerCase(),
      true,
      'Email получателя шары совпадает с TECH_B_EMAIL',
      expectedResult,
    );
    // 1.1: вместо списка Cal ID показан экран одной шары со строками рейт-тегов.
    await page.checkElementCount(page.calIdList, 0, expectedResult);
    await page.checkVisibility(page.shareRateRows.first(), expectedResult);
  }
}
