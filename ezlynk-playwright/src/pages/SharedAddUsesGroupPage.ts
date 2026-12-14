import { test, type Locator, type Page } from '@playwright/test';
import { SHARED_ADD_USES_GROUP as data } from '../testdata/sharedAddUsesGroup.js';
import { EcuProfileReshareUsesPage } from './EcuProfileReshareUsesPage.js';
import type { SharedAddUsesGroupRecipient } from './SharedAddUsesGroupRecipient.js';

type SharedAddUsesGroupFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedAddUsesGroupFixtures.js').test>[2]
>[0];

/** Запись группы профилей одного рейт-тега в ответе API экрана отдельной шары. */
type RateGroupRecord = {
  rate?: { name?: string };
  usesLeft?: number;
  ecuProfiles?: { name: string }[];
};

/** Тело запроса изменения uses группы рейт-тега. */
type ChangeUsesRequest = { count?: number; ecuProfileRateId?: number };

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Техник A кейса AA-900872-001: экран отдельной шары Cal ID F_SUPERDUTY_1112_67LCA ("SHARED BY ME" →
 * запись техника B), окно "Add uses" группы "Unrated"; техник B — в отдельной сессии.
 */
export class SharedAddUsesGroupPage extends EcuProfileReshareUsesPage {
  /** Значение uses группы "Unrated" до шага 1 (Y). */
  initialUses = 0;

  /** Имена профилей группы "Unrated" из ответа API экрана шары. */
  private groupProfiles: string[] = [];

  /** Тело запроса изменения uses, отправленного кнопкой "Submit". */
  private changeRequest: ChangeUsesRequest | undefined;

  /**
   * Создаёт страницу техника A.
   * @param page Страница техника A.
   * @param repeatIndex Номер повтора теста.
   * @param recipient Сессия техника B в отдельном контексте браузера.
   */
  constructor(
    page: Page,
    repeatIndex: number,
    readonly recipient: SharedAddUsesGroupRecipient,
  ) {
    super(page, repeatIndex);
  }

  /**
   * Находит ссылку "Add uses" в строке рейт-тега "Unrated".
   * @returns Локатор ссылки открытия окна.
   */
  get addUsesLink(): Locator {
    return this.rateRow
      .locator('.action-link')
      .filter({ hasText: buildExactText(data.addUsesText) });
  }

  /**
   * Находит содержимое окна "Add uses" (хост-компонент Angular считается скрытым).
   * @returns Локатор содержимого окна.
   */
  get addUsesModal(): Locator {
    return this.page.locator('app-ecu-profile-add-uses-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок "Add uses" окна.
   * @returns Локатор заголовка.
   */
  get modalTitle(): Locator {
    return this.addUsesModal.locator('.title').filter({ hasText: data.modalTitle });
  }

  /**
   * Находит название рейт-тега в окне.
   * @returns Локатор рейт-тега окна.
   */
  get modalRate(): Locator {
    return this.addUsesModal.locator('app-rate-label-name');
  }

  /**
   * Находит поле количества добавляемых uses.
   * @returns Локатор поля ввода.
   */
  get usesToAddInput(): Locator {
    return this.page.locator('app-ecu-profile-add-uses-modal input[name="usesToAdd"]');
  }

  /**
   * Находит кнопку "Submit" окна.
   * @returns Локатор кнопки отправки.
   */
  get submitButton(): Locator {
    return this.page
      .locator('app-ecu-profile-add-uses-modal app-button')
      .filter({ hasText: buildExactText(data.submitText) });
  }

  /**
   * Возвращает имена профилей группы "Unrated", прочитанные при подготовке.
   * @returns Непустой список имён профилей группы.
   */
  getGroupProfiles(): string[] {
    if (this.groupProfiles.length === 0) throw new Error('Профили группы не прочитаны');
    return [...this.groupProfiles];
  }

  /**
   * Возвращает тело отправленного запроса изменения uses.
   * @returns Тело запроса.
   */
  getChangeRequest(): ChangeUsesRequest {
    if (!this.changeRequest) throw new Error('Запрос изменения uses не отправлен');
    return this.changeRequest;
  }

  /**
   * Читает через API экрана шары группу рейт-тега "Unrated": профили и usesLeft.
   * Отсутствие группы, пустая группа или нехватка профилей Test Data — невыполненное предусловие.
   * @returns Профили и usesLeft группы.
   */
  readRateGroup(): Promise<{ names: string[]; usesLeft: number | undefined }> {
    const path = data.api.buildCalIdShare(this.getTechnicianRecord().companyId);
    return test.step(`Прочитать группу рейт-тега [api=${path}, рейт-тег=${data.rateName}]`, async () => {
      const share = this.getCalIdShare();
      const url = new URL(path, this.page.url());
      url.searchParams.set('id', String(share.id));
      url.searchParams.set('type', String(share.type));
      const response = await this.page.request.get(url.href);
      if (!response.ok()) throw new Error(`Экран шары ${data.calId}: HTTP ${response.status()}`);
      const body = (await response.json()) as { records?: RateGroupRecord[] };
      const groups = (body.records ?? []).filter((record) => record.rate?.name === data.rateName);
      const names = (groups.at(0)?.ecuProfiles ?? []).map((profile) => profile.name);
      if (groups.length !== 1 || names.length === 0)
        throw new Error(
          `Предусловие не выполнено: групп "${data.rateName}" — ${groups.length}, профилей — ${names.length}`,
        );
      const missing = data.caseProfiles.filter((name) => !names.includes(name));
      if (missing.length > 0)
        throw new Error(`Предусловие не выполнено: в группе нет профилей ${missing.join(', ')}`);
      return { names, usesLeft: groups.at(0)?.usesLeft };
    });
  }

  /**
   * Preconditions: вход техником A, "SHARED BY ME" → запись техника B → экран шары Cal ID; фиксирует
   * профили группы "Unrated" и её uses (Y); вход техником B и проверка, что у каждого профиля группы
   * отображается Y.
   */
  async prepareAddUsesCase(): Promise<void> {
    await this.prepareReshareCase();
    await this.openCalIdShareScreen();
    const group = await this.readRateGroup();
    // В группу на время попадают профили параллельных кейсов (имена с меткой прогона), их удаляют
    // в любой момент: проверяются только профили Test Data кейса.
    this.groupProfiles = group.names.filter((name) => data.caseProfiles.includes(name));
    this.initialUses = await this.readRateUses();
    if (group.usesLeft !== this.initialUses)
      throw new Error(
        `Предусловие не выполнено: uses группы в строке ${this.initialUses}, в API ${group.usesLeft}`,
      );
    await this.recipient.logIn();
    await this.recipient.openCalIdList();
    for (const name of this.groupProfiles) {
      const uses = await this.recipient.readUsesLeft(name);
      if (uses !== this.initialUses)
        throw new Error(
          `Предусловие не выполнено: у профиля ${name} техника B uses ${uses}, у группы ${this.initialUses}`,
        );
    }
  }

  /**
   * Шаг 1: "Add uses" в строке рейт-тега "Unrated" и ожидание поля окна.
   */
  async openAddUsesModal(): Promise<void> {
    await this.hover(this.rateRow);
    await this.click(this.addUsesLink);
    await this.waitFor(this.usesToAddInput);
  }

  /**
   * Шаг 3: "Submit" и ожидание успешного ответа изменения uses и закрытия окна.
   */
  async submitUsesChange(): Promise<void> {
    const changed = this.trackResponse(
      'POST',
      (url) => url.pathname === data.api.changeUses,
      data.loadTimeoutMs,
    );
    await this.click(this.submitButton);
    await test.step(`Дождаться изменения uses [api=${data.api.changeUses}]`, async () => {
      const response = await changed;
      if (!response.ok())
        throw new Error(`Изменение uses отклонено стендом: HTTP ${response.status()}`);
      this.changeRequest = response.request().postDataJSON() as ChangeUsesRequest;
    });
    await this.waitFor(this.usesToAddInput, 'detached');
  }

  /**
   * Проверяет у техника B строку профиля и остаток "Uses left: N".
   * @param name Имя профиля.
   * @param uses Ожидаемое значение uses.
   * @param expectedResult Текст ожидаемого результата.
   */
  async checkProfileUsesLeft(name: string, uses: number, expectedResult: string): Promise<void> {
    const recipient = this.recipient;
    await recipient.checkElementCount(recipient.findProfileRow(name), 1, expectedResult);
    await recipient.checkText(
      recipient.findUsesLeft(name),
      new RegExp(`^\\s*Uses left: ${uses}\\s*$`),
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900872-001: "Add uses" в строке "Unrated" экрана шары F_SUPERDUTY_1112_67LCA, ввод 3
   * и Submit — uses группы и каждого её профиля у техника B равны Y + 3.
   * @param fixtures Подготовленные сессии кейса и текст ожидаемого результата.
   */
  static async checkAddUsesGroup({
    sharedAddUsesGroupPage: page,
    expectedResult,
  }: SharedAddUsesGroupFixtures): Promise<void> {
    const expected11 = data.expected.modalOpened;
    const expected31 = data.expected.rowIncreased;
    const expected32 = data.expected.profilesUpdated;
    const expectedUses = page.initialUses + data.usesToAdd;
    const profiles = page.getGroupProfiles();
    const lastProfile = profiles.pop() ?? '';

    // Шаг 1: "Add uses" в строке рейт-тега "Unrated".
    await page.openAddUsesModal();
    // 1.1: открывается окно "Add uses" группы "Unrated" Cal ID кейса.
    await page.checkVisibility(page.addUsesModal, expected11);
    await page.checkVisibility(page.modalTitle, expected11);
    await page.checkText(page.modalRate, buildExactText(data.rateName), expected11);
    await page.checkTextContains(page.addUsesModal, data.calId, expected11);
    await page.checkVisibility(page.usesToAddInput, expected11);

    // Шаг 2: 3 в поле "Add uses:" (на стенде "Uses to add").
    await page.fill(page.usesToAddInput, String(data.usesToAdd));

    // Шаг 3: Submit.
    await page.submitUsesChange();
    // 3.1: значение uses группы равно Y + 3.
    await page.checkEqual(
      page.getChangeRequest().count,
      data.usesToAdd,
      'count запроса изменения uses',
      expected31,
    );
    await page.checkText(page.rateUses, new RegExp(`^\\s*${expectedUses}\\s*$`), expected31);

    // 3.2: каждый профиль группы у техника B показывает "Uses left: Y + 3".
    await page.recipient.openCalIdList();
    for (const name of profiles) await page.checkProfileUsesLeft(name, expectedUses, expected32);
    await page.checkProfileUsesLeft(lastProfile, expectedUses, expectedResult);
  }
}
