import { test, type Locator } from '@playwright/test';
import { SHARED_WITH_ME_REQUEST_MORE as data } from '../testdata/sharedWithMeRequestMore.js';
import { SHARED_WITH_ME_TECHNICIAN_SHARES as shares } from '../testdata/sharedWithMeTechnicianShares.js';
import { SharedWithMeTechnicianSharesPage } from './SharedWithMeTechnicianSharesPage.js';

type SharedWithMeRequestMoreFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedWithMeRequestMoreFixtures.js').test>[2]
>[0];

/** Техник, расшаривший профили, из ответа деталей шары Cal ID. */
type ShareOwner = { id: number; name: string; phone: string; email: string };

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение совпадения текста с точностью до пробелов.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatSpacedText(text: string): RegExp {
  return new RegExp(`^\\s*${text.split(/\s+/).map(formatRegExpLiteral).join('\\s+')}\\s*$`);
}

/**
 * Формирует регулярное выражение телефона: те же цифры, между ними допускаются разделители форматирования.
 * @param phone Телефон из ответа стенда.
 * @returns Регулярное выражение телефона.
 */
function formatPhonePattern(phone: string): RegExp {
  const digits = phone.replace(/\D/g, '').split('');
  if (!digits.length) throw new Error('В деталях шары нет телефона техника A');
  return new RegExp(`^\\s*\\+?${digits.join('[\\s()-]*')}\\s*$`);
}

/** Экран шары Cal ID во вкладке "SHARED WITH ME" техника B и окно "REQUEST MORE". */
export class SharedWithMeRequestMorePage extends SharedWithMeTechnicianSharesPage {
  /** Техник A из ответа деталей открытой шары. */
  private shareOwner: ShareOwner | undefined;

  /**
   * Находит строку рейт-тега кейса на экране шары.
   * @returns Локатор строки.
   */
  get rateRow(): Locator {
    return this.page.locator('app-sharing-profiles-list app-table-body-row').filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatSpacedText(data.rateTag) }),
    });
  }

  /**
   * Находит кнопку "Request More" в строке рейт-тега кейса.
   * @returns Локатор кнопки.
   */
  get requestMoreButton(): Locator {
    return this.rateRow
      .locator('.action-link')
      .filter({ hasText: formatSpacedText(data.requestMoreText) });
  }

  /**
   * Находит окно "REQUEST MORE" (сам хост Playwright считает скрытым, видимость проверяется по содержимому).
   * @returns Локатор окна.
   */
  get requestMoreWindow(): Locator {
    return this.page.locator('app-request-more-modal');
  }

  /**
   * Находит заголовок окна.
   * @returns Локатор заголовка.
   */
  get windowTitle(): Locator {
    return this.requestMoreWindow.locator('app-modal-header .title');
  }

  /**
   * Находит текст окна.
   * @returns Локатор текста.
   */
  get windowMessage(): Locator {
    return this.requestMoreWindow.locator('app-modal-body .message');
  }

  /**
   * Находит Cal ID, выделенный в тексте окна.
   * @returns Локатор Cal ID.
   */
  get windowCalId(): Locator {
    return this.windowMessage.locator('b');
  }

  /**
   * Находит имя техника в окне (пара с аватаром).
   * @returns Локатор имени.
   */
  get ownerName(): Locator {
    return this.requestMoreWindow
      .locator('app-pair')
      .filter({ has: this.page.locator('app-avatar') })
      .locator('app-pair-content .truncated-text-inner');
  }

  /**
   * Находит значение пары окна по её подписи.
   * @param label Подпись пары.
   * @returns Локатор значения.
   */
  findPairContent(label: string): Locator {
    return this.requestMoreWindow
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: formatSpacedText(label) }),
      })
      .locator('app-pair-content');
  }

  /**
   * Находит ссылку Email техника в окне.
   * @returns Локатор ссылки.
   */
  get ownerEmailLink(): Locator {
    return this.findPairContent(data.emailLabel).locator('a[href^="mailto:"]');
  }

  /**
   * Находит кнопку закрытия окна.
   * @returns Локатор кнопки.
   */
  get closeWindowButton(): Locator {
    return this.requestMoreWindow.locator('app-modal-close-button');
  }

  /**
   * Открывает стартовую страницу кейса: экран шары Cal ID из записи техника A и запоминает техника из ответа.
   */
  async openCalIdShareScreen(): Promise<void> {
    await this.openSenderShares();
    const path = `${shares.api.sharedWithMeList}/${this.getSenderRecord().companyId}/calId`;
    // Слушатель ответа подключается до нажатия, чтобы не пропустить запрос деталей шары.
    const detailsLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === path,
      { timeout: data.loadTimeoutMs },
    );
    const [response] = await Promise.all([
      detailsLoaded,
      this.click(this.findCalIdRow(data.calId).locator('.calid')),
    ]);
    await test.step(`Дождаться экрана шары [cal_id=${data.calId}, api=${path}]`, async () => {
      if (!response.ok())
        throw new Error(`Детали шары ${data.calId} не загрузились: HTTP ${response.status()}`);
      const body = (await response.json()) as { companyInfo?: ShareOwner };
      if (!body.companyInfo) throw new Error(`В деталях шары ${data.calId} нет отправителя`);
      this.shareOwner = body.companyInfo;
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      await this.requestMoreButton.waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Возвращает техника A из ответа деталей шары.
   * @returns Техник, расшаривший профили.
   */
  getShareOwner(): ShareOwner {
    if (!this.shareOwner) throw new Error('Экран шары не открыт при подготовке');
    return this.shareOwner;
  }

  /**
   * Шаг 1: нажимает "Request More" и ждёт заголовка окна.
   */
  async openRequestMoreWindow(): Promise<void> {
    await this.click(this.requestMoreButton);
    await test.step(`Дождаться окна REQUEST MORE [локатор=${this.windowTitle}]`, async () => {
      await this.windowTitle.waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Читает Email техника в окне: текст и адрес ссылки.
   * @returns Текст и href ссылки Email.
   */
  readOwnerEmail(): Promise<{ text: string; href: string }> {
    return test.step(`Прочитать Email техника в окне [локатор=${this.ownerEmailLink}]`, async () => ({
      text: (await this.ownerEmailLink.innerText()).trim(),
      href: (await this.ownerEmailLink.getAttribute('href')) ?? '',
    }));
  }

  /**
   * Cleanup: закрывает окно без отправки запроса, если оно открыто.
   */
  async closeRequestMoreWindow(): Promise<void> {
    await test.step(`Закрыть окно REQUEST MORE [локатор=${this.closeWindowButton}]`, async () => {
      if (!(await this.closeWindowButton.count())) return;
      await this.closeWindowButton.click();
      await this.requestMoreWindow.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900873-001: экран шары F_SUPERDUTY_1112_67LCA → "Request More" → окно "REQUEST MORE".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRequestMoreWindow({
    sharedWithMeRequestMorePage: page,
    expectedResult,
  }: SharedWithMeRequestMoreFixtures): Promise<void> {
    const owner = page.getShareOwner();
    const sender = page.getSenderRecord();

    // Шаг 1: "Request More".
    await page.openRequestMoreWindow();

    // 1.1: открыто окно "REQUEST MORE".
    await page.checkVisibility(page.windowTitle, expectedResult);
    await page.checkText(page.windowTitle, formatSpacedText(data.windowTitle), expectedResult);
    // 1.1: текст окна с Cal ID шары.
    await page.checkText(
      page.windowMessage,
      formatSpacedText(data.buildMessage(data.calId)),
      expectedResult,
    );
    await page.checkText(page.windowCalId, formatSpacedText(data.calId), expectedResult);
    // 1.1: данные техника, расшарившего профили, — техник A, владелец открытой шары.
    await page.checkEqual(owner.id, sender.companyId, 'Id отправителя шары', expectedResult);
    await page.checkEqual(
      owner.name,
      shares.technicianAName,
      'Имя отправителя шары',
      expectedResult,
    );
    // Сравнивается признак совпадения, чтобы Email из окружения не попал в название шага отчёта.
    await page.checkEqual(
      owner.email.toLowerCase() === shares.readTechnicianAEmail().toLowerCase(),
      true,
      'Email отправителя шары совпадает с TECH_A_EMAIL',
      expectedResult,
    );
    await page.checkText(page.ownerName, formatSpacedText(owner.name), expectedResult);
    await page.checkText(
      page.findPairContent(data.phoneLabel),
      formatPhonePattern(owner.phone),
      expectedResult,
    );
    // Email в окне сравнивается признаком совпадения с отправителем, чтобы адрес не попал в отчёт.
    await page.checkVisibility(page.ownerEmailLink, expectedResult);
    const email = await page.readOwnerEmail();
    await page.checkEqual(
      email.text.toLowerCase() === owner.email.toLowerCase(),
      true,
      'Email в окне совпадает с Email отправителя шары',
      expectedResult,
    );
    await page.checkEqual(
      email.href.toLowerCase() === `mailto:${owner.email}`.toLowerCase(),
      true,
      'Ссылка mailto в окне ведёт на Email отправителя шары',
      expectedResult,
    );
  }
}
