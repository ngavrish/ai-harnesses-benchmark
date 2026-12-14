import { test, type Locator } from '@playwright/test';
import { SHARED_WITH_ME_TECHNICIAN_SHARES as data } from '../testdata/sharedWithMeTechnicianShares.w5.js';
import { SharingToTechsPage } from './SharingToTechsPage.w5.js';

type SharedWithMeTechnicianSharesFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedWithMeTechnicianSharesFixtures.w5.js').test>[2]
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

/** Окно "ECU PROFILES SHARED WITH ME" одной шары Cal ID, прочитанное с экрана. */
type ShareAccess = {
  /** Id отправителя из запроса, который приложение отправило при открытии окна. */
  senderId: unknown;
  calId: string;
  senderName: string;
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
   * Находит окно "ECU PROFILES SHARED WITH ME", открытое ссылкой "[N] profiles" записи Cal ID.
   * @returns Локатор содержимого окна.
   */
  get profilesWindow(): Locator {
    return this.page.locator('app-ecu-profiles-shared-with-me .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна.
   * @returns Локатор заголовка.
   */
  get windowTitle(): Locator {
    return this.profilesWindow.locator('app-modal-title .title');
  }

  /**
   * Находит значение "CAL ID" окна.
   * @returns Локатор значения.
   */
  get windowCalId(): Locator {
    return this.profilesWindow.locator('.overview__value-cal-id');
  }

  /**
   * Находит значение "SHARED BY" окна.
   * @returns Локатор имени отправителя.
   */
  get windowSender(): Locator {
    return this.profilesWindow.locator('.overview__value-company-name');
  }

  /**
   * Находит заголовок списка "ECU PROFILES (N)".
   * @returns Локатор заголовка списка.
   */
  get profilesListTitle(): Locator {
    return this.profilesWindow.locator('.shared-with-me-ecu-profiles-list__title');
  }

  /**
   * Находит названия профилей списка окна.
   * @returns Локатор названий.
   */
  get profileNames(): Locator {
    return this.profilesWindow.locator('.share-ecu-profiles-and-folders-table__name');
  }

  /**
   * Находит кнопку закрытия окна "ECU PROFILES SHARED WITH ME".
   * @returns Локатор кнопки.
   */
  get closeProfilesWindowButton(): Locator {
    return this.page.locator('app-ecu-profiles-shared-with-me app-modal-close-button');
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
    // Глобальный спиннер может появиться повторно после загрузки списка и перехватить клик:
    // пробный клик ждёт, пока ячейку ничто не перекрывает, и сам ничего не нажимает.
    await test.step(`Дождаться доступности строки техника A [техник=${data.technicianAName}]`, async () => {
      await this.senderNameCell.click({ trial: true, timeout: data.loadTimeoutMs });
    });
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
   * Нажимает ссылку "[N] profiles" записи Cal ID, читает окно "ECU PROFILES SHARED WITH ME" с экрана
   * и закрывает его, возвращаясь к списку шар от техника A.
   * @param calId Название Cal ID из Test Data.
   * @returns Отправитель и названия расшаренных профилей, показанные в окне.
   */
  async readShareAccess(calId: string): Promise<ShareAccess> {
    // Слушатель запроса, который отправит само приложение, подключается до нажатия.
    const listed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.sharedWithMeProfiles,
      { timeout: data.loadTimeoutMs },
    );
    const [response] = await Promise.all([
      listed,
      this.click(this.findCalIdRow(calId).locator('.calid-count')),
    ]);
    const access =
      await test.step(`Прочитать окно профилей шары [cal_id=${calId}, локатор=${this.profilesWindow}]`, async () => {
        if (!response.ok())
          throw new Error(`Окно профилей шары ${calId} не загрузилось: HTTP ${response.status()}`);
        await this.profilesWindow
          .locator('.shared-with-me-ecu-profiles-list._loaded')
          .waitFor({ timeout: data.loadTimeoutMs });
        const sent = (response.request().postDataJSON() ?? {}) as { senderCompanyId?: unknown };
        return {
          senderId: sent.senderCompanyId,
          calId: (await this.windowCalId.innerText()).trim(),
          senderName: (await this.windowSender.innerText()).trim(),
          profiles: (await this.profileNames.allTextContents()).map((text) => text.trim()),
        };
      });
    await this.click(this.closeProfilesWindowButton);
    await test.step(`Дождаться закрытия окна профилей [cal_id=${calId}]`, () =>
      this.profilesWindow.waitFor({ state: 'detached', timeout: data.loadTimeoutMs }));
    return access;
  }

  /**
   * Читает названия Cal ID, показанные в списке шар от техника A.
   * @returns Названия Cal ID без пробелов по краям.
   */
  readCalIdNames(): Promise<string[]> {
    return test.step(`Прочитать Cal ID списка шар [локатор=${this.calIdRows}]`, async () =>
      (await this.calIdRows.locator('.calid').allTextContents()).map((text) => text.trim()));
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
    for (const [calId, profiles] of Object.entries(data.sharedProfiles)) {
      await page.checkVisibility(page.findCalIdRow(calId), expectedResult);
      await page.checkTextContains(
        page.findCalIdRow(calId).locator('.calid-count'),
        /\d+ profiles?/,
        expectedResult,
      );
      const access = await page.readShareAccess(calId);
      await page.checkEqual(
        String(access.senderId),
        String(record.companyId),
        `Id отправителя в запросе окна профилей шары ${calId}`,
        expectedResult,
      );
      await page.checkEqual(access.calId, calId, `CAL ID окна профилей шары`, expectedResult);
      await page.checkEqual(
        access.senderName,
        data.technicianAName,
        `SHARED BY окна профилей шары ${calId}`,
        expectedResult,
      );
      for (const profile of profiles)
        await page.checkContains(access.profiles, profile, `Профили шары ${calId}`, expectedResult);
    }
    // Итог 2.1: ни один Cal ID Test Data не отсутствует в списке шар от техника A на экране.
    const sharedCalIds = await page.readCalIdNames();
    await page.checkDeepEqual(
      Object.keys(data.sharedProfiles).filter((calId) => !sharedCalIds.includes(calId)),
      [],
      'Cal ID Test Data, отсутствующие в списке шар от техника A',
      expectedResult,
    );
  }
}
