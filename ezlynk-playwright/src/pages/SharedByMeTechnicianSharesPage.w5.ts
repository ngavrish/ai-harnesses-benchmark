import { test, type Locator } from '@playwright/test';
import { SHARED_BY_ME_TECHNICIAN_SHARES as data } from '../testdata/sharedByMeTechnicianShares.w5.js';
import { SharingToTechsPage } from './SharingToTechsPage.w5.js';

type SharedByMeTechnicianSharesFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedByMeTechnicianSharesFixtures.w5.js').test>[2]
>[0];

/** Запись техника-получателя в списке "SHARED BY ME". */
type TechnicianRecord = {
  companyId: number;
  companyName: string;
  companyEmail: string;
  calIdsCount: number;
};

/** Шара одного Cal ID в списке шар техника. */
type CalIdShareRecord = { name: string; ecuProfileCount: number; id: number; type: number };

/** Ответ списка шар, созданных техником A для выбранного техника. */
type TechnicianSharesBody = {
  companyName: string;
  countTotal: number;
  records: CalIdShareRecord[];
};

/** Ответ деталей шары одного Cal ID. */
type CalIdShareDetailsBody = { companyInfo?: { id: number; name: string; email: string } };

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`, flags);
}

/** Вкладка "SHARED BY ME" техника A: строка техника B и открывающийся список его шар. */
export class SharedByMeTechnicianSharesPage extends SharingToTechsPage {
  /** Запись техника B из ответа списка "SHARED BY ME", прочитанная при подготовке. */
  private technicianRecord: TechnicianRecord | undefined;

  /** Ответ списка шар техника B, полученный после нажатия его строки. */
  private technicianShares: TechnicianSharesBody | undefined;

  /**
   * Находит первую хлебную крошку списка шар — раздел шар текущего пользователя.
   * @returns Локатор заголовка крошки.
   */
  get sharedByMeBreadcrumb(): Locator {
    return this.page.locator(
      `app-breadcrumbs a.breadcrumb-item[href="${data.routes.sharedByMe}"] .item-title`,
    );
  }

  /**
   * Находит имя текущего аккаунта в боковом меню.
   * @returns Локатор имени аккаунта.
   */
  get accountName(): Locator {
    return this.page.locator('.sidebar-item .sidebar-item-right .sidebar-item-single-line:visible');
  }

  /**
   * Находит вкладку "SHARED BY ME".
   * @returns Локатор ссылки вкладки.
   */
  get sharedByMeTab(): Locator {
    return this.page.locator(`app-routed-tab a.tab[href="${data.routes.sharedByMe}"]`);
  }

  /**
   * Находит вкладку "SHARED BY ME" в активном состоянии.
   * @returns Локатор активной ссылки вкладки.
   */
  get activeSharedByMeTab(): Locator {
    return this.page.locator(`app-routed-tab a.tab.active[href="${data.routes.sharedByMe}"]`);
  }

  /**
   * Находит кликабельную ячейку имени техника B в списке "SHARED BY ME".
   * Строка ищется по имени из Test Data: Email из окружения не должен попадать в названия шагов отчёта,
   * а соответствие имени и Email техника B проверено по ответу списка при подготовке.
   * @returns Локатор ячейки.
   */
  get technicianNameCell(): Locator {
    return this.page
      .locator('app-table-body-row app-table-body-cell.pointer')
      .filter({ hasText: formatExactText(data.technicianBName) });
  }

  /**
   * Находит последнюю хлебную крошку страницы (имя выбранного техника).
   * @returns Локатор заголовка крошки.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last .item-title');
  }

  /**
   * Находит строки Cal ID в списке шар техника.
   * @returns Локатор строк таблицы.
   */
  get calIdRows(): Locator {
    return this.page.locator('app-sharing-cal-id-list app-table-body-row');
  }

  /**
   * Находит ячейки Cal ID в списке шар техника.
   * @returns Локатор ячеек.
   */
  get calIdCells(): Locator {
    return this.calIdRows.locator('.calid');
  }

  /**
   * Находит счётчик профилей в строке указанного Cal ID.
   * @param calId Название Cal ID.
   * @returns Локатор ячейки "N profiles".
   */
  findProfileCountCell(calId: string): Locator {
    return this.calIdRows
      .filter({ has: this.page.locator('.calid', { hasText: formatExactText(calId) }) })
      .locator('.calid-count');
  }

  /**
   * Открывает "Sharing To Techs" и запоминает запись техника B из ответа списка "SHARED BY ME".
   * Отсутствие техника B в списке — невыполненное предусловие кейса.
   */
  async openSharingToTechsWithList(): Promise<void> {
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос списка.
    const listLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.sharedByMeList,
      { timeout: data.loadTimeoutMs },
    );
    const [listResponse] = await Promise.all([listLoaded, this.openSharingToTechs()]);
    await test.step(`Запомнить запись техника B [api=${data.api.sharedByMeList}, учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      if (!listResponse.ok())
        throw new Error(`Список SHARED BY ME не загрузился: HTTP ${listResponse.status()}`);
      const body = (await listResponse.json()) as { records?: TechnicianRecord[] };
      const email = data.readTechnicianBEmail().toLowerCase();
      const record = (body.records ?? []).find(
        (item) => item.companyEmail?.toLowerCase() === email,
      );
      if (!record)
        throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME техника A');
      // Строка в UI ищется по имени, поэтому имя записи с Email техника B должно совпадать с Test Data.
      if (record.companyName !== data.technicianBName)
        throw new Error(`Предусловие не выполнено: имя техника B в списке — ${record.companyName}`);
      const sameName = (body.records ?? []).filter(
        (item) => item.companyName === data.technicianBName,
      );
      if (sameName.length !== 1)
        throw new Error(
          `Предусловие не выполнено: строк "${data.technicianBName}" — ${sameName.length}`,
        );
      if (record.calIdsCount < 1)
        throw new Error(
          'Предусловие не выполнено: техник A не поделился с техником B ни одним Cal ID',
        );
      this.technicianRecord = record;
    });
  }

  /**
   * Открывает вкладку "SHARED BY ME" и ждёт её активного состояния.
   * Повторное нажатие активной вкладки запроса не отправляет, поэтому ожидается состояние вкладки.
   */
  async openSharedByMeTab(): Promise<void> {
    await this.click(this.sharedByMeTab);
    await test.step(`Дождаться вкладки SHARED BY ME [путь=${data.routes.sharedByMe}]`, async () => {
      await this.activeSharedByMeTab.waitFor({ timeout: data.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Нажимает строку техника B и ждёт адреса, ответа и строк списка его шар.
   */
  async openTechnicianShares(): Promise<void> {
    const record = this.getTechnicianRecord();
    const detailPath = `${data.api.sharedByMeList}/${record.companyId}`;
    const detailRoute = `${data.routes.sharedByMe}/${record.companyId}`;
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос списка шар.
    const detailLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === detailPath,
      { timeout: data.loadTimeoutMs },
    );
    const [detailResponse] = await Promise.all([detailLoaded, this.click(this.technicianNameCell)]);
    await test.step(`Дождаться списка шар техника B [путь=${detailRoute}]`, async () => {
      if (!detailResponse.ok())
        throw new Error(`Список шар техника B не загрузился: HTTP ${detailResponse.status()}`);
      this.technicianShares = (await detailResponse.json()) as TechnicianSharesBody;
      // Адрес и строки списка проверяются ассертами 2.1 с повторами; здесь ждём только загрузку.
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Возвращает запомненную запись техника B.
   * @returns Запись техника B из списка "SHARED BY ME".
   */
  getTechnicianRecord(): TechnicianRecord {
    if (!this.technicianRecord) throw new Error('Запись техника B не прочитана при подготовке');
    return this.technicianRecord;
  }

  /**
   * Возвращает запомненный ответ списка шар техника B.
   * @returns Тело ответа списка шар.
   */
  getTechnicianShares(): TechnicianSharesBody {
    if (!this.technicianShares) throw new Error('Список шар техника B не загружен');
    return this.technicianShares;
  }

  /**
   * Читает отображаемые Cal ID списка шар.
   * @returns Названия Cal ID без пробелов по краям, отсортированные по алфавиту.
   */
  readCalIds(): Promise<string[]> {
    return test.step(`Прочитать Cal ID списка шар [локатор=${this.calIdCells}]`, async () =>
      (await this.calIdCells.allTextContents()).map((text) => text.trim()).sort());
  }

  /**
   * Читает получателя шары одного Cal ID через UI: нажимает Cal ID в списке шар, ждёт запрос деталей,
   * который отправляет само приложение, и возвращается к списку шар кнопкой "Назад" браузера.
   * @param share Запись шары Cal ID из списка шар техника B.
   * @returns Id компании и Email получателя из companyInfo ответа приложению.
   */
  async readShareRecipient(share: CalIdShareRecord): Promise<{ id: number; email: string }> {
    const record = this.getTechnicianRecord();
    const path = `${data.api.sharedByMeList}/${record.companyId}/calId`;
    const calIdCell = this.calIdCells.filter({ hasText: formatExactText(share.name) });
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос деталей шары.
    const detailsLoaded = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === path &&
          url.searchParams.get('id') === String(share.id)
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    const [response] = await Promise.all([detailsLoaded, this.click(calIdCell)]);
    return test.step(`Прочитать получателя шары [api=${path}, cal_id=${share.name}]`, async () => {
      if (!response.ok())
        throw new Error(`Детали шары ${share.name} не прочитаны: HTTP ${response.status()}`);
      const info = ((await response.json()) as CalIdShareDetailsBody).companyInfo;
      if (!info?.email) throw new Error(`В деталях шары ${share.name} нет получателя`);
      await this.page.goBack();
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      await calIdCell.waitFor({ timeout: data.loadTimeoutMs });
      return { id: info.id, email: info.email };
    });
  }

  /**
   * Сценарий AA-900837-001: вкладка "SHARED BY ME" → строка техника B → список шар, созданных для техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTechnicianShares({
    sharedByMeTechnicianSharesPage: page,
    expectedResult,
  }: SharedByMeTechnicianSharesFixtures): Promise<void> {
    // Шаг 1: вкладка SHARED BY ME.
    await page.openSharedByMeTab();
    // Шаг 2: строка техника B.
    await page.openTechnicianShares();
    const record = page.getTechnicianRecord();
    const shares = page.getTechnicianShares();

    // 2.1: открыт список шар техника B.
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.sharedByMe}/${record.companyId}(\\?|$)`),
      {},
      data.expected.listOpened,
    );
    await page.checkText(
      page.lastBreadcrumb,
      formatExactText(data.technicianBName),
      data.expected.listOpened,
    );
    await page.checkEqual(
      shares.companyName,
      data.technicianBName,
      'companyName списка шар',
      data.expected.listOpened,
    );
    await page.checkMinimum(
      shares.countTotal,
      1,
      'countTotal списка шар',
      data.expected.listOpened,
    );
    await page.checkElementCount(page.calIdRows, shares.countTotal, data.expected.listOpened);

    // 2.2: каждая шара создана техником A для техника B.
    // Создатель — текущий аккаунт техника A, список открыт в его разделе "ECU Profiles shared by me".
    await page.checkText(page.accountName, formatExactText(data.technicianAName), expectedResult);
    await page.checkText(
      page.sharedByMeBreadcrumb,
      formatExactText(data.sharedByMeBreadcrumb),
      expectedResult,
    );
    await page.checkEqual(
      shares.records.length,
      shares.countTotal,
      'записей шар в ответе = countTotal',
      expectedResult,
    );
    const uiCalIds = await page.readCalIds();
    for (const calId of uiCalIds)
      await page.checkContains(
        data.sharedCalIds,
        calId,
        `Cal ID ${calId} среди Cal ID Test Data`,
        expectedResult,
      );
    const technicianBEmail = data.readTechnicianBEmail().toLowerCase();
    for (const share of shares.records) {
      const recipient = await page.readShareRecipient(share);
      await page.checkEqual(
        recipient.id,
        record.companyId,
        `Id компании получателя шары ${share.name}`,
        expectedResult,
      );
      // Сравнивается признак совпадения, чтобы Email из окружения не попал в название шага отчёта.
      await page.checkEqual(
        recipient.email.toLowerCase() === technicianBEmail,
        true,
        `Email получателя шары ${share.name} совпадает с TECH_B_EMAIL`,
        expectedResult,
      );
      await page.checkText(
        page.findProfileCountCell(share.name),
        new RegExp(`^\\s*${share.ecuProfileCount} profiles?\\s*$`),
        expectedResult,
      );
    }
    // Отображаемые строки — ровно шары из ответа списка шар техника B, проверенные выше.
    await page.checkDeepEqual(
      uiCalIds,
      shares.records.map((share) => share.name).sort(),
      'Cal ID списка шар техника B',
      expectedResult,
    );
  }
}
