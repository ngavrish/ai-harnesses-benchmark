import { test, type Locator } from '@playwright/test';
import { SHARED_WITH_ME_TECHNICIAN_SHARES as data } from '../testdata/sharedWithMeTechnicianShares.js';
import { SharingToTechsPage } from './SharingToTechsPage.js';

type SharedWithMeTechnicianSharesFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedWithMeTechnicianSharesFixtures.js').test>[2]
>[0];

/** Запись техника-отправителя в списке "SHARED WITH ME". */
type SenderRecord = {
  companyId: number;
  companyName: string;
  companyEmail: string;
  calIdsCount: number;
};

/** Шара одного Cal ID в списке шар от техника. */
type CalIdShareRecord = { name: string; ecuProfileCount: number; id: number; type: number };

/** Ответ списка шар, полученных текущим техником от выбранного техника. */
type SenderSharesBody = {
  companyName: string;
  countTotal: number;
  records: CalIdShareRecord[];
};

/** Ответ деталей шары одного Cal ID. */
type CalIdShareDetailsBody = {
  companyInfo?: { id: number; name: string; email: string };
  records?: { ecuProfiles: { name: string }[] | null }[];
};

/** Отправитель и профили шары одного Cal ID. */
type ShareAccess = {
  senderId: number;
  senderName: string;
  senderEmail: string;
  profiles: string[];
};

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
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`);
}

/** Вкладка "SHARED WITH ME" техника B: строка техника A и открывающийся список его шар. */
export class SharedWithMeTechnicianSharesPage extends SharingToTechsPage {
  /** Кейс выполняется в сессии техника B — получателя шар. */
  protected override readonly loginAccount = 'TECH_B' as const;

  /** Запись техника A из ответа списка "SHARED WITH ME". */
  private senderRecord: SenderRecord | undefined;

  /** Ответ списка шар от техника A, полученный после нажатия его строки. */
  private senderShares: SenderSharesBody | undefined;

  /**
   * Находит имя текущего аккаунта в боковом меню.
   * @returns Локатор имени аккаунта.
   */
  get accountName(): Locator {
    return this.page.locator('.sidebar-item .sidebar-item-right .sidebar-item-single-line:visible');
  }

  /**
   * Находит кликабельную ячейку имени техника A в списке "SHARED WITH ME".
   * Строка ищется по имени из Test Data; соответствие имени и Email техника A проверяется по ответу списка.
   * @returns Локатор ячейки.
   */
  get senderNameCell(): Locator {
    return this.page
      .locator('app-table-body-row app-table-body-cell.pointer')
      .filter({ hasText: formatExactText(data.technicianAName) });
  }

  /**
   * Находит первую хлебную крошку списка шар — раздел шар, полученных текущим пользователем.
   * @returns Локатор заголовка крошки.
   */
  get sharedWithMeBreadcrumb(): Locator {
    return this.page.locator(
      `app-breadcrumbs a.breadcrumb-item[href="${data.routes.sharedWithMe}"] .item-title`,
    );
  }

  /**
   * Находит последнюю хлебную крошку страницы (имя выбранного техника).
   * @returns Локатор заголовка крошки.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last .item-title');
  }

  /**
   * Находит строки Cal ID в списке шар.
   * @returns Локатор строк таблицы.
   */
  get calIdRows(): Locator {
    return this.page.locator('app-sharing-cal-id-list app-table-body-row');
  }

  /**
   * Находит строку списка шар по Cal ID.
   * @param calId Название Cal ID.
   * @returns Локатор строки.
   */
  findCalIdRow(calId: string): Locator {
    return this.calIdRows.filter({
      has: this.page.locator('.calid', { hasText: formatExactText(calId) }),
    });
  }

  /**
   * Открывает вкладку "SHARED WITH ME" и запоминает запись техника A из ответа списка.
   * Отсутствие техника A в списке — невыполненное предусловие кейса.
   */
  async openSharedWithMeList(): Promise<void> {
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос списка.
    const listLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.sharedWithMeList,
      { timeout: data.loadTimeoutMs },
    );
    const [listResponse] = await Promise.all([listLoaded, this.openSharedWithMeTab()]);
    await test.step(`Запомнить запись техника A [api=${data.api.sharedWithMeList}, учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      if (!listResponse.ok())
        throw new Error(`Список SHARED WITH ME не загрузился: HTTP ${listResponse.status()}`);
      const records = ((await listResponse.json()) as { records?: SenderRecord[] }).records ?? [];
      const sameName = records.filter((item) => item.companyName === data.technicianAName);
      const [record] = sameName;
      if (!record || sameName.length !== 1)
        throw new Error(
          `Предусловие не выполнено: строк "${data.technicianAName}" в SHARED WITH ME — ${sameName.length}`,
        );
      // Email сравнивается признаком, чтобы значение из окружения не попало в отчёт.
      if (record.companyEmail?.toLowerCase() !== data.readTechnicianAEmail().toLowerCase())
        throw new Error(
          'Предусловие не выполнено: строка "autotester" не принадлежит TECH_A_EMAIL',
        );
      if (record.calIdsCount < 1)
        throw new Error(
          'Предусловие не выполнено: техник A не поделился с техником B ни одним Cal ID',
        );
      this.senderRecord = record;
    });
  }

  /**
   * Нажимает строку техника A и ждёт ответа списка его шар.
   */
  async openSenderShares(): Promise<void> {
    const record = this.getSenderRecord();
    const detailPath = `${data.api.sharedWithMeList}/${record.companyId}`;
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос списка шар.
    const detailLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === detailPath,
      { timeout: data.loadTimeoutMs },
    );
    const [detailResponse] = await Promise.all([detailLoaded, this.click(this.senderNameCell)]);
    await test.step(`Дождаться списка шар техника A [api=${detailPath}]`, async () => {
      if (!detailResponse.ok())
        throw new Error(`Список шар техника A не загрузился: HTTP ${detailResponse.status()}`);
      this.senderShares = (await detailResponse.json()) as SenderSharesBody;
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Возвращает запомненную запись техника A.
   * @returns Запись техника A из списка "SHARED WITH ME".
   */
  getSenderRecord(): SenderRecord {
    if (!this.senderRecord) throw new Error('Запись техника A не прочитана при подготовке');
    return this.senderRecord;
  }

  /**
   * Возвращает запомненный ответ списка шар от техника A.
   * @returns Тело ответа списка шар.
   */
  getSenderShares(): SenderSharesBody {
    if (!this.senderShares) throw new Error('Список шар техника A не загружен');
    return this.senderShares;
  }

  /**
   * Читает отправителя и профили шары Cal ID через API деталей шары в сессии текущего техника.
   * @param calId Название Cal ID из Test Data.
   * @returns Отправитель и названия расшаренных профилей.
   */
  readShareAccess(calId: string): Promise<ShareAccess> {
    const record = this.getSenderRecord();
    const path = `${data.api.sharedWithMeList}/${record.companyId}/calId`;
    return test.step(`Прочитать доступ к шаре [api=${path}, cal_id=${calId}]`, async () => {
      const share = this.getSenderShares().records.find((item) => item.name === calId);
      if (!share) throw new Error(`Шары Cal ID ${calId} нет в ответе списка шар`);
      const url = new URL(path, this.page.url());
      url.searchParams.set('id', String(share.id));
      url.searchParams.set('type', String(share.type));
      const response = await this.page.request.get(url.toString());
      if (!response.ok())
        throw new Error(`Детали шары ${calId} не прочитаны: HTTP ${response.status()}`);
      const body = (await response.json()) as CalIdShareDetailsBody;
      if (!body.companyInfo) throw new Error(`В деталях шары ${calId} нет отправителя`);
      return {
        senderId: body.companyInfo.id,
        senderName: body.companyInfo.name,
        senderEmail: body.companyInfo.email ?? '',
        profiles: (body.records ?? []).flatMap((item) =>
          (item.ecuProfiles ?? []).map((profile) => profile.name),
        ),
      };
    });
  }

  /**
   * Сценарий AA-900841-001: вкладка "SHARED WITH ME" → строка техника A → список шар от техника A.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSenderShares({
    sharedWithMeTechnicianSharesPage: page,
    expectedResult,
  }: SharedWithMeTechnicianSharesFixtures): Promise<void> {
    // Шаг 1: вкладка "SHARED WITH ME".
    await page.openSharedWithMeList();
    // Шаг 2: запись техника A ("autotester").
    await page.openSenderShares();
    const record = page.getSenderRecord();
    const shares = page.getSenderShares();

    // 2.1: открыт список шар от техника A в сессии текущего техника B.
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.sharedWithMe}/${record.companyId}(\\?|$)`),
      {},
      expectedResult,
    );
    await page.checkText(page.accountName, formatExactText(data.technicianBName), expectedResult);
    await page.checkText(
      page.sharedWithMeBreadcrumb,
      formatExactText(data.sharedWithMeBreadcrumb),
      expectedResult,
    );
    await page.checkText(
      page.lastBreadcrumb,
      formatExactText(data.technicianAName),
      expectedResult,
    );
    await page.checkEqual(
      shares.companyName,
      data.technicianAName,
      'companyName списка шар',
      expectedResult,
    );
    await page.checkElementCount(page.calIdRows, shares.countTotal, expectedResult);

    // 2.1: каждая шара Test Data видна технику B, создана техником A и даёт доступ к профилям Test Data.
    const technicianAEmail = data.readTechnicianAEmail().toLowerCase();
    for (const [calId, profiles] of Object.entries(data.sharedProfiles)) {
      await page.checkVisibility(page.findCalIdRow(calId), expectedResult);
      const access = await page.readShareAccess(calId);
      await page.checkEqual(
        access.senderId,
        record.companyId,
        `Id отправителя шары ${calId}`,
        expectedResult,
      );
      await page.checkEqual(
        access.senderName,
        data.technicianAName,
        `Имя отправителя шары ${calId}`,
        expectedResult,
      );
      // Сравнивается признак совпадения, чтобы Email из окружения не попал в название шага отчёта.
      await page.checkEqual(
        access.senderEmail.toLowerCase() === technicianAEmail,
        true,
        `Email отправителя шары ${calId} совпадает с TECH_A_EMAIL`,
        expectedResult,
      );
      await page.checkTextContains(
        page.findCalIdRow(calId).locator('.calid-count'),
        /\d+ profiles?/,
        expectedResult,
      );
      for (const profile of profiles)
        await page.checkContains(access.profiles, profile, `Профили шары ${calId}`, expectedResult);
    }
    // Итог 2.1: ни один Cal ID Test Data не отсутствует в ответе списка шар от техника A.
    const sharedCalIds = shares.records.map((share) => share.name);
    await page.checkDeepEqual(
      Object.keys(data.sharedProfiles).filter((calId) => !sharedCalIds.includes(calId)),
      [],
      'Cal ID Test Data, отсутствующие в списке шар от техника A',
      expectedResult,
    );
  }
}
