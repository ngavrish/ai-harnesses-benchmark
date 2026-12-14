import { test, type Locator, type Response } from '@playwright/test';
import { SHARED_CAL_ID_PROFILES_LINK as data } from '../testdata/sharedCalIdProfilesLink.js';
import { SharedByMeTechnicianSharesPage } from './SharedByMeTechnicianSharesPage.w5.js';

type SharedCalIdProfilesLinkFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedCalIdProfilesLinkFixtures.w5.js').test>[2]
>[0];

/** Тело запроса списка окна "My shared ECU profiles". */
type OwnerListRequest = {
  calibrationIdentification?: { id: number };
  receiverCompanyId?: string | number;
  isShared?: boolean;
};

/** Ответ списка одной секции окна "My shared ECU profiles". */
type OwnerListBody = {
  fullScopeEcuProfileCount: number;
  folders?: { name: string }[];
  ecuProfiles?: { name: string }[];
};

/** Секция окна: тело запроса и ответ. */
type OwnerSection = { request: OwnerListRequest; body: OwnerListBody };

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

/**
 * Собирает названия элементов верхнего уровня секции из ответа: папки и профили.
 * @param body Ответ списка секции.
 * @returns Названия по алфавиту.
 */
function collectSectionNames(body: OwnerListBody): string[] {
  return [...(body.folders ?? []), ...(body.ecuProfiles ?? [])].map((item) => item.name).sort();
}

/**
 * Техник A (AA-900844-001): "Sharing To Techs" → "SHARED BY ME" → запись техника B → ссылка "[N] profiles"
 * записи Cal ID F_SUPERDUTY_1112_67LCA и окно "My shared ECU profiles".
 */
export class SharedCalIdProfilesLinkPage extends SharedByMeTechnicianSharesPage {
  /** Секции окна по признаку isShared запроса. */
  private sections: { shared: OwnerSection; available: OwnerSection } | undefined;

  /**
   * Находит ссылку "[N] profiles" в записи Cal ID кейса.
   * @returns Локатор ссылки.
   */
  get profilesLink(): Locator {
    return this.findProfileCountCell(data.calId);
  }

  /**
   * Находит окно "My shared ECU profiles".
   * @returns Локатор содержимого окна.
   */
  get profilesWindow(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me .modal-adaptive-content-holder');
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
   * Находит значение "SHARED WITH" окна.
   * @returns Локатор имени получателя.
   */
  get windowRecipient(): Locator {
    return this.profilesWindow.locator('.overview__value-company-name');
  }

  /**
   * Находит секцию окна по классу её заголовка.
   * @param kind "_shared" — "ALREADY SHARED", "_to-share" — "AVAILABLE FOR SHARING".
   * @returns Локатор секции.
   */
  findSection(kind: '_shared' | '_to-share'): Locator {
    return this.profilesWindow.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator(`.shared-by-me-ecu-profiles-list__title.${kind}`),
    });
  }

  /**
   * Находит заголовок секции окна.
   * @param kind Класс заголовка секции.
   * @returns Локатор заголовка.
   */
  findSectionTitle(kind: '_shared' | '_to-share'): Locator {
    return this.findSection(kind).locator('.shared-by-me-ecu-profiles-list__title');
  }

  /**
   * Находит строки верхнего уровня секции (папки и профили).
   * @param kind Класс заголовка секции.
   * @returns Локатор строк.
   */
  findSectionRows(kind: '_shared' | '_to-share'): Locator {
    return this.findSection(kind).locator('ul.share-ecu-profiles-and-folders-tree > li');
  }

  /**
   * Выполняет Preconditions техника A: вход, "Sharing To Techs" → запись техника B.
   */
  async prepareOwner(): Promise<void> {
    await this.prepareCase();
    await this.openSharingToTechsWithList();
    await this.openTechnicianShares();
    await this.waitFor(this.profilesLink);
  }

  /**
   * Подключает ожидание ответа списка секции окна по признаку isShared.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @returns Ожидание ответа.
   */
  trackSectionResponse(isShared: boolean): Promise<Response> {
    return this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.sharedByMeProfiles &&
        (response.request().postDataJSON() as OwnerListRequest | null)?.isShared === isShared,
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Нажимает "[N] profiles" записи Cal ID и запоминает запросы и ответы обеих секций окна.
   */
  async openProfilesWindow(): Promise<void> {
    // Слушатели ответов подключаются до нажатия, чтобы не пропустить быстрые ответы.
    const sharedListed = this.trackSectionResponse(true);
    const availableListed = this.trackSectionResponse(false);
    const [sharedResponse, availableResponse] = await Promise.all([
      sharedListed,
      availableListed,
      this.click(this.profilesLink),
    ]);
    await test.step(`Дождаться окна профилей техника A [api=${data.api.sharedByMeProfiles}]`, async () => {
      this.sections = {
        shared: await this.parseSectionResponse(sharedResponse),
        available: await this.parseSectionResponse(availableResponse),
      };
      await this.profilesWindow
        .locator('.shared-by-me-ecu-profiles-list._loaded')
        .nth(1)
        .waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Разбирает запрос и ответ списка секции окна.
   * @param response Ответ списка секции.
   * @returns Тело запроса и ответ секции.
   */
  async parseSectionResponse(response: Response): Promise<OwnerSection> {
    if (!response.ok())
      throw new Error(`Список секции окна не загрузился: HTTP ${response.status()}`);
    return {
      request: response.request().postDataJSON() as OwnerListRequest,
      body: (await response.json()) as OwnerListBody,
    };
  }

  /**
   * Возвращает запомненные секции окна.
   * @returns Секции "ALREADY SHARED" и "AVAILABLE FOR SHARING".
   */
  getSections(): { shared: OwnerSection; available: OwnerSection } {
    if (!this.sections) throw new Error('Окно профилей техника A не открыто');
    return this.sections;
  }

  /**
   * Читает названия строк верхнего уровня секции: у профиля — title строки, у папки — title её линии.
   * @param kind Класс заголовка секции.
   * @returns Названия по алфавиту.
   */
  readSectionNames(kind: '_shared' | '_to-share'): Promise<string[]> {
    const rows = this.findSectionRows(kind);
    return test.step(`Прочитать строки секции окна [секция=${kind}]`, async () =>
      (
        await rows.evaluateAll((items) =>
          items.map(
            (item) =>
              item.getAttribute('title') ??
              item
                .querySelector('.share-ecu-profiles-and-folders-tree__line')
                ?.getAttribute('title') ??
              '',
          ),
        )
      )
        .map((name) => name.trim())
        .sort());
  }

  /**
   * Сценарий AA-900844-001: "[N] profiles" Cal ID F_SUPERDUTY_1112_67LCA у техника A ("SHARED BY ME")
   * и у техника B ("SHARED WITH ME").
   * @param fixtures Страницы техников A и B и текст ожидаемого результата.
   */
  static async checkCalIdProfilesLink({
    sharedCalIdProfilesLinkPage: page,
    sharedCalIdProfilesRecipient: recipient,
    expectedResult,
  }: SharedCalIdProfilesLinkFixtures): Promise<void> {
    const ownerExpected = data.expected.ownerProfiles;
    const technicianB = page.getTechnicianRecord();
    const ownerShare = page.getTechnicianShares().records.find((item) => item.name === data.calId);
    if (!ownerShare) throw new Error(`Записи Cal ID ${data.calId} нет в списке шар техника B`);

    // Шаг 1: техник A нажимает "[N] profiles" записи Cal ID на вкладке "SHARED BY ME".
    await page.openProfilesWindow();
    const { shared, available } = page.getSections();

    // 1.1: окно профилей Cal ID для техника B с расшаренными и доступными для шаринга профилями.
    await page.checkText(
      page.windowTitle,
      formatExactText(data.ownerWindowTitle, 'i'),
      ownerExpected,
    );
    await page.checkText(page.windowCalId, formatExactText(data.calId), ownerExpected);
    await page.checkText(
      page.windowRecipient,
      formatExactText(data.technicianBName),
      ownerExpected,
    );
    for (const [label, section] of Object.entries({ shared, available })) {
      // Обе секции запрошены для Cal ID нажатой записи и получателя — техника B.
      await page.checkEqual(
        section.request.calibrationIdentification?.id,
        ownerShare.id,
        `Cal ID запроса секции ${label}`,
        ownerExpected,
      );
      await page.checkEqual(
        String(section.request.receiverCompanyId),
        String(technicianB.companyId),
        `Получатель запроса секции ${label}`,
        ownerExpected,
      );
    }
    await page.checkText(
      page.findSectionTitle('_shared'),
      new RegExp(`^\\s*ALREADY SHARED \\(${shared.body.fullScopeEcuProfileCount}\\)\\s*$`, 'i'),
      ownerExpected,
    );
    await page.checkMinimum(
      shared.body.fullScopeEcuProfileCount,
      1,
      'Расшаренных профилей Cal ID',
      ownerExpected,
    );
    await page.checkElementCount(
      page.findSectionRows('_shared'),
      collectSectionNames(shared.body).length,
      ownerExpected,
    );
    await page.checkDeepEqual(
      await page.readSectionNames('_shared'),
      collectSectionNames(shared.body),
      'Строки секции ALREADY SHARED',
      ownerExpected,
    );
    await page.checkText(
      page.findSectionTitle('_to-share'),
      new RegExp(
        `^\\s*AVAILABLE FOR SHARING \\(${available.body.fullScopeEcuProfileCount}\\)\\s*$`,
        'i',
      ),
      ownerExpected,
    );
    await page.checkMinimum(
      available.body.fullScopeEcuProfileCount,
      1,
      'Профилей Cal ID, доступных для шаринга',
      ownerExpected,
    );
    await page.checkElementCount(
      page.findSectionRows('_to-share'),
      collectSectionNames(available.body).length,
      ownerExpected,
    );
    await page.checkDeepEqual(
      await page.readSectionNames('_to-share'),
      collectSectionNames(available.body),
      'Строки секции AVAILABLE FOR SHARING',
      ownerExpected,
    );

    // Шаг 2: техник B нажимает "[N] profiles" записи Cal ID на вкладке "SHARED WITH ME".
    const technicianA = recipient.getSenderRecord();
    const recipientShare = recipient
      .getSenderShares()
      .records.find((item) => item.name === data.calId);
    if (!recipientShare) throw new Error(`Записи Cal ID ${data.calId} нет в списке шар техника A`);
    await recipient.openProfilesWindow();
    const window = recipient.getProfilesWindow();

    // 2.1: только профили, расшаренные технику B.
    await recipient.checkText(
      recipient.windowTitle,
      formatExactText(data.recipientWindowTitle, 'i'),
      expectedResult,
    );
    await recipient.checkText(recipient.windowCalId, formatExactText(data.calId), expectedResult);
    await recipient.checkText(
      recipient.windowSender,
      formatExactText(data.technicianAName),
      expectedResult,
    );
    await recipient.checkEqual(
      window.request.calibrationIdentification?.id,
      recipientShare.id,
      'Cal ID запроса окна техника B',
      expectedResult,
    );
    await recipient.checkEqual(
      String(window.request.senderCompanyId),
      String(technicianA.companyId),
      'Отправитель запроса окна техника B',
      expectedResult,
    );
    await recipient.checkText(
      recipient.profilesListTitle,
      new RegExp(`^\\s*ECU PROFILES \\(${window.countTotal}\\)\\s*$`, 'i'),
      expectedResult,
    );
    await recipient.checkEqual(
      window.records.length,
      window.countTotal,
      'Профилей в ответе = countTotal',
      expectedResult,
    );
    for (const record of window.records)
      await recipient.checkEqual(
        record.calibrationIdentificationName,
        data.calId,
        `Cal ID профиля ${record.name}`,
        expectedResult,
      );
    await recipient.checkElementCount(recipient.sharingControls, 0, expectedResult);
    await recipient.checkElementCount(
      recipient.profileNames,
      window.records.length,
      expectedResult,
    );
    const names = await recipient.readProfileNames();
    for (const profile of data.sharedProfiles)
      await recipient.checkContains(names, profile, 'Профили окна техника B', expectedResult);
    // Итог 2.1: окно показывает ровно список профилей, расшаренных технику B.
    await recipient.checkDeepEqual(
      names,
      window.records.map((record) => record.name).sort(),
      'Профили окна техника B',
      expectedResult,
    );
  }
}
