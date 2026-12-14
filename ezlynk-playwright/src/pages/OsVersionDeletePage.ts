import { expect, test, type Locator, type Request } from '@playwright/test';
import { OS_INCREMENTAL_UPDATE as osData } from '../testdata/osIncrementalUpdate.js';
import { OS_VERSION_DELETE as data } from '../testdata/osVersionDelete.js';
import { OsIncrementalUpdatePage } from './OsIncrementalUpdatePage.js';

type OsVersionDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/osVersionDeleteFixtures.js').test>[2]
>[0];

/** Прочитанное состояние окна подтверждения удаления и списка до подтверждения. */
type ConfirmationState = {
  modalVisible: boolean;
  title: string;
  version: string;
  message: string;
  cancelVisible: boolean;
  deleteVisible: boolean;
  testRowVisible: boolean;
  testRecordOnServer: boolean;
  deleteRequests: number;
};

/** Результат подтверждения удаления тестовой версии. */
type DeletionState = {
  deleteRequestsBeforeConfirm: number;
  deleteRequests: number;
  deleteStatus: number | undefined;
  testRowRemoved: boolean;
};

/**
 * Приводит текст к сравнимому виду: пробельные последовательности схлопываются, края обрезаются.
 * @param text Текст со страницы.
 * @returns Нормализованный текст.
 */
function normalizeText(text: string | null): string {
  return (text ?? '').replace(/\s+/gu, ' ').trim();
}

/**
 * Вкладка "OPERATING SYSTEM" с тестовой версией ОС: удаление версии значком корзины боковой панели
 * через окно подтверждения. Вход, создание тестовой версии и Cleanup — из страницы AA-901326-001.
 */
export class OsVersionDeletePage extends OsIncrementalUpdatePage {
  /** Идентификатор тестовой версии ОС на сервере. */
  private testVersionId: number | undefined;

  /** Количество запросов DELETE тестовой версии с момента нажатия корзины. */
  private deleteRequests = 0;

  /** Обработчик запросов, считающий DELETE тестовой версии; снимается в Cleanup. */
  private deleteListener: ((request: Request) => void) | undefined;

  /**
   * Возвращает "Private comments" тестовой версии с меткой прогона кейса AA-901327-001.
   * @returns Комментарий тестовой версии.
   */
  protected override get versionComment(): string {
    return data.versionComment;
  }

  /**
   * Находит видимый значок корзины боковой панели.
   * @returns Локатор значка корзины.
   */
  get trashButton(): Locator {
    return this.sidePanel.locator('app-button-icon[test-id$="_delete"]').filter({ visible: true });
  }

  /**
   * Находит окно подтверждения удаления.
   * @returns Локатор app-delete-modal.
   */
  get deleteModal(): Locator {
    return this.page.locator('app-delete-modal');
  }

  /**
   * Находит заголовок окна подтверждения удаления.
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.deleteModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку окна подтверждения удаления по подписи.
   * @param label Подпись кнопки.
   * @returns Локатор кнопки.
   */
  locateDeleteModalButton(label: 'Cancel' | 'Delete'): Locator {
    return this.deleteModal
      .locator('app-button')
      .filter({ hasText: new RegExp(`^\\s*${label}\\s*$`, 'u') });
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "OPERATING SYSTEM", тестовая версия ОС
   * создана мастером "Add update" и показана в списке.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openOsTab();
    if (await this.readServerRecord())
      throw new Error(`Версия ОС ${this.version} уже есть на стенде — номер сборки занят`);
    const record = await this.createTestVersion();
    this.testVersionId = record.id;
  }

  /**
   * Проверяет, что запрос — DELETE тестовой версии ОС.
   * @param request Исходящий запрос страницы.
   * @returns true для DELETE .../firmware/{id тестовой версии}.
   */
  private isTestVersionDelete(request: Request): boolean {
    const path = new URL(request.url()).pathname.replace(/\/$/u, '').toLowerCase();
    return (
      request.method() === 'DELETE' &&
      path === `${osData.api.list}/${this.testVersionId}`.toLowerCase()
    );
  }

  /**
   * Шаг 2: нажимает корзину боковой панели и ждёт окно подтверждения; с этого момента считает
   * запросы DELETE тестовой версии. Повторный клик — только пока окна нет и DELETE не отправлен.
   */
  async openDeleteConfirmation(): Promise<void> {
    if (this.testVersionId === undefined)
      throw new Error('Идентификатор тестовой версии ОС не известен — счётчик DELETE невозможен');
    this.deleteListener = (request: Request) => {
      if (this.isTestVersionDelete(request)) this.deleteRequests++;
    };
    this.page.on('request', this.deleteListener);
    await test.step(`Нажать значок корзины на боковой панели [версия=${this.version}]`, () =>
      expect(async () => {
        const modalShown = await this.deleteModalTitle.isVisible();
        if (!modalShown && this.deleteRequests === 0) await this.trashButton.click();
        await expect(this.deleteModalTitle).toBeVisible({ timeout: data.clickTimeoutMs });
      })
        .toPass({ timeout: data.requestTimeoutMs })
        // Если окно так и не появилось, это фиксирует проверка 2.1, а не тайм-аут действия.
        .catch(() => undefined));
  }

  /**
   * Читает текст элемента, если он есть на странице; иначе возвращает пустую строку без ожидания.
   * @param locator Локатор элемента.
   * @returns Нормализованный текст DOM элемента или пустая строка.
   */
  private async readOptionalText(locator: Locator): Promise<string> {
    return normalizeText((await locator.count()) ? await locator.first().textContent() : '');
  }

  /**
   * Читает окно подтверждения и наличие тестовой версии в списке и на сервере до подтверждения.
   * Заголовок выводится заглавными через CSS, поэтому читается textContent.
   * @returns Состояние окна и списка.
   */
  readConfirmation(): Promise<ConfirmationState> {
    return test.step(`Прочитать окно подтверждения удаления [версия=${this.version}]`, async () => ({
      modalVisible: await this.deleteModalTitle.isVisible(),
      title: await this.readOptionalText(this.deleteModalTitle),
      version: await this.readOptionalText(
        this.deleteModal.locator('.g-value-container .value:not(.value-from)'),
      ),
      message: await this.readOptionalText(this.deleteModal.locator('.messageBottom')),
      cancelVisible: await this.locateDeleteModalButton('Cancel').isVisible(),
      deleteVisible: await this.locateDeleteModalButton('Delete').isVisible(),
      testRowVisible: await this.versionRow.isVisible(),
      testRecordOnServer: (await this.readServerRecord()) !== undefined,
      deleteRequests: this.deleteRequests,
    }));
  }

  /**
   * Шаг 3: нажимает Delete в окне подтверждения, ждёт ответ DELETE и исчезновение строки.
   * Потерянный клик повторяется, пока новый DELETE не отправлен.
   * @returns Число DELETE до и после подтверждения, статус ответа и исчезновение строки.
   */
  async confirmDeletion(): Promise<DeletionState> {
    const deleteButton = this.locateDeleteModalButton('Delete');
    const deleted = this.page.waitForResponse(
      (response) => this.isTestVersionDelete(response.request()),
      { timeout: data.requestTimeoutMs },
    );
    deleted.catch(() => undefined);
    const before = this.deleteRequests;
    await test.step(`Нажать кнопку Delete окна подтверждения [версия=${this.version}]`, () =>
      expect(async () => {
        if (this.deleteRequests === before && (await deleteButton.isVisible()))
          await deleteButton.click();
        await expect
          .poll(() => this.deleteRequests, { timeout: data.clickTimeoutMs })
          .toBeGreaterThan(before);
      }).toPass({ timeout: data.requestTimeoutMs }));
    // Сетевой сбой без ответа фиксирует проверка 3.1 (статус не получен), а не тайм-аут ожидания.
    const deleteStatus =
      await test.step(`Дождаться ответа на удаление версии ОС [версия=${this.version}]`, () =>
        deleted.then(
          (response) => response.status(),
          () => undefined,
        ));
    const testRowRemoved =
      await test.step(`Дождаться исчезновения строки версии ОС [версия=${this.version}]`, () =>
        this.versionRow.waitFor({ state: 'detached', timeout: data.requestTimeoutMs }).then(
          () => true,
          () => false,
        ));
    return {
      deleteRequestsBeforeConfirm: before,
      deleteRequests: this.deleteRequests,
      deleteStatus,
      testRowRemoved,
    };
  }

  /**
   * Cleanup: снимает счётчик запросов и удаляет тестовую версию, если сценарий её не удалил.
   */
  async cleanCase(): Promise<void> {
    if (this.deleteListener) this.page.off('request', this.deleteListener);
    await this.removeTestVersion();
  }

  /**
   * Сценарий AA-901327-001: удаление версии ОС выполняется только после подтверждения.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkDeleteConfirmation({
    osVersionDeletePage: page,
    expectedResult,
  }: OsVersionDeleteFixtures): Promise<void> {
    // Шаг 1: нажать строку тестовой версии ОС.
    await page.selectVersion();
    // Шаг 2: нажать значок корзины на боковой панели.
    await page.openDeleteConfirmation();
    // 2.1: окно подтверждения с тестовой версией; версия ещё в списке и на сервере, DELETE не отправлен.
    await page.checkDeepEqual(
      await page.readConfirmation(),
      {
        modalVisible: true,
        title: data.deleteModal.title,
        version: String(page.version),
        message: data.deleteModal.message,
        cancelVisible: true,
        deleteVisible: true,
        testRowVisible: true,
        testRecordOnServer: true,
        deleteRequests: 0,
      },
      '2.1 Окно подтверждения удаления показано, тестовая версия остаётся в списке',
      data.expected.confirmation,
    );
    // Шаг 3: подтвердить удаление.
    const deletion = await page.confirmDeletion();
    // 3.1: до Delete запросов удаления не было, после — ровно один успешный; строки тестовой версии
    // в списке нет, записи нет на сервере.
    await page.checkDeepEqual(
      {
        ...deletion,
        testRows: await page.versionRow.count(),
        testRecordOnServer: (await page.readServerRecord()) !== undefined,
      },
      {
        deleteRequestsBeforeConfirm: 0,
        deleteRequests: 1,
        deleteStatus: 200,
        testRowRemoved: true,
        testRows: 0,
        testRecordOnServer: false,
      },
      '3.1 Тестовая версия удалена из списка',
      expectedResult,
    );
  }
}
