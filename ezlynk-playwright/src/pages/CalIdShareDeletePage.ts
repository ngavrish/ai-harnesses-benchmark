import { test, type Locator, type Request } from '@playwright/test';
import { CAL_ID_SHARE_DELETE as data } from '../testdata/calIdShareDelete.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_SHARE_DELETE } from '../testdata/ecuProfileShareDelete.w4.js';
import type { CalIdShareDeleteRecipient } from './CalIdShareDeleteRecipient.js';
import { EcuProfileShareDeletePage } from './EcuProfileShareDeletePage.w4.js';

type CalIdShareDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/calIdShareDeleteFixtures.js').test>[2]
>[0];

/** Запись Cal ID в списке шар техника B. */
type CalIdShareRecord = { name: string; id: number; type: number };

/** Тело запроса удаления шары Cal ID. */
type DeleteSharesRequest = {
  receiverCompanyId?: number | string;
  calibrationIdentification?: { id?: number; type?: number };
};

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Список Cal ID шар техника B у техника A (кейс AA-900878-001): "Sharing To Techs" → "SHARED BY ME" →
 * запись техника B; "Delete shares" в записи Cal ID R672350BCA и окно "DELETE SHARES". Для Preconditions
 * и Cleanup — восстановление шары R672350BCA визардом "NEW SHARE" (кнопка "New share").
 */
export class CalIdShareDeletePage extends EcuProfileShareDeletePage {
  /** Id компании техника B из списка "SHARED BY ME". */
  private recipientCompanyId: number | undefined;

  /**
   * Находит строки списка Cal ID шар техника B.
   * @returns Локатор строк таблицы.
   */
  get calIdRows(): Locator {
    return this.page.locator('app-sharing-cal-id-list app-table-body-row');
  }

  /**
   * Находит строку Cal ID в списке шар техника B по ячейке Cal ID с точным текстом.
   * @param calId Название Cal ID.
   * @returns Локатор строки таблицы.
   */
  findCalIdRow(calId: string): Locator {
    return this.calIdRows.filter({
      has: this.page.locator('.calid', { hasText: buildExactText(calId) }),
    });
  }

  /**
   * Находит кнопку "Delete shares" в записи Cal ID R672350BCA.
   * @returns Локатор кнопки.
   */
  get calIdDeleteSharesLink(): Locator {
    return this.findCalIdRow(data.calId).locator('.delete-shares-cell .delete-shares-link');
  }

  /**
   * Возвращает id компании техника B, прочитанный при подготовке.
   * @returns Id компании.
   */
  get companyId(): number {
    if (this.recipientCompanyId === undefined) throw new Error('Id компании техника B не прочитан');
    return this.recipientCompanyId;
  }

  /**
   * Читает id компании техника B из ответа списка "SHARED BY ME".
   * @returns Id компании или undefined, если записи техника B нет.
   */
  async readRecipientCompanyId(): Promise<number | undefined> {
    const body = (await this.readSharedByMe()) as {
      records?: { companyEmail?: string; companyId?: number }[];
    };
    const email = this.recipientEmail.toLowerCase();
    return (body.records ?? []).find((item) => item.companyEmail?.toLowerCase() === email)
      ?.companyId;
  }

  /**
   * Открывает список Cal ID шар техника B по адресу и читает ответ его API.
   * @returns Записи Cal ID шар техника B.
   */
  async openTechnicianCalIds(): Promise<CalIdShareRecord[]> {
    const path = data.api.buildTechnicianShares(this.companyId);
    const listed = this.startApiWait('GET', path);
    await this.openRoute(data.routes.buildTechnicianShares(this.companyId));
    const body = await test.step(`Дождаться списка Cal ID техника B [путь=${path}]`, async () =>
      (await (await listed).json()) as { records?: CalIdShareRecord[] });
    await this.waitFor(this.globalSpinner, 'hidden');
    return body.records ?? [];
  }

  /**
   * Восстанавливает шару Cal ID R672350BCA технику B: "SHARED BY ME" → "New share" → Email техника B →
   * "Next" → Cal ID → "Next" → чекбокс "AAT-REAL RAM 4MB" → "Next" → "Add uses:" 0 → "Share".
   */
  async restoreCalIdShare(): Promise<void> {
    await this.openSharedByMe();
    await this.click(this.newShareButton);
    await this.waitFor(this.technicianEmailInput);
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    const calId = this.getCalIdItem(data.calId);
    const checkmark = calId.locator('.wizard-row__checkmark img');
    const selected = await test.step(`Проверить выбор Cal ID [cal_id=${data.calId}]`, async () =>
      (await checkmark.count()) > 0);
    if (!selected) await this.click(calId);
    await this.waitFor(checkmark);
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(data.sharedProfile.name);
    await this.scrollToRow(profile);
    if (!CHECKED_CLASS.test((await this.getAttribute(profile, 'class')) ?? ''))
      await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
    await this.submitNextStep('POST', shareData.api.uses);
    // "Add uses:" остаётся 0 (пустое поле): прежний остаток uses восстанавливается при пересоздании шары.
    await this.checkValue(this.usesInput.first(), /^0?$/);
    await this.submitShareCreation();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Нажимает "Delete" в открытом окне "DELETE SHARES" и дожидается удаления шары. Если стенд не успел
   * ответить и показал окно "REQUEST NOT COMPLETED", оно закрывается "OK"; шара, которую стенд всё же
   * не удалил, удаляется повторно ("Delete shares" → "Delete").
   * @returns Отправленный запрос удаления шары.
   */
  async submitDeleteShares(): Promise<Request> {
    for (let attempt = 1; ; attempt++) {
      const requested = this.page.waitForRequest(
        (request) =>
          request.method() === 'DELETE' &&
          new URL(request.url()).pathname === data.api.deleteCalIdShares,
        { timeout: data.deleteRequestTimeoutMs },
      );
      requested.catch(() => undefined);
      const responded = this.trackSlowResponse(
        'DELETE',
        (path) => path === data.api.deleteCalIdShares,
      );
      await this.click(this.deleteSharesConfirmButton);
      const response =
        await test.step(`Дождаться удаления шары [cal_id=${data.calId}, попытка=${attempt}]`, () =>
          Promise.race([
            responded,
            this.infoModalTitle
              .first()
              .waitFor({ timeout: ECU_PROFILE_SHARE_DELETE.operationTimeoutMs })
              .then(() => undefined),
          ]));
      if (response) return response.request();
      const request = await test.step(`Дождаться запроса удаления [cal_id=${data.calId}]`, () =>
        requested.then(
          (sent) => sent,
          () => undefined,
        ));
      await this.click(this.getModalButton('app-info-modal', 'OK').first());
      await this.waitFor(this.infoModalContent.first(), 'detached');
      if (request && !(await this.readCalIdShared())) return request;
      if (attempt >= data.deleteAttempts)
        throw new Error(`Шара ${data.calId} не удалена за ${attempt} попытки`);
      await this.click(this.calIdDeleteSharesLink);
      await this.waitFor(this.deleteSharesModalTitle);
    }
  }

  /**
   * Проверяет по списку Cal ID техника B, есть ли шара Cal ID R672350BCA.
   * @returns Признак записи Cal ID в списке.
   */
  async readCalIdShared(): Promise<boolean> {
    return (await this.openTechnicianCalIds()).some((record) => record.name === data.calId);
  }

  /**
   * Preconditions кейса: вход техника A; шара R672350BCA технику B (восстанавливается, если её нет);
   * копии техника B; стартовая страница — список Cal ID шар техника B.
   * @param recipient Техник B в отдельной сессии браузера.
   */
  async prepareCalIdShareDeleteCase(recipient: CalIdShareDeleteRecipient): Promise<void> {
    this.recipientEmail = ECU_PROFILE_SHARE_DELETE.readEnv('TECH_B_EMAIL');
    await this.logIn();
    this.loggedIn = true;
    this.recipientCompanyId = await this.readRecipientCompanyId();
    if (this.recipientCompanyId === undefined || !(await this.readCalIdShared())) {
      await this.restoreCalIdShare();
      this.recipientCompanyId = await this.readRecipientCompanyId();
    }
    await recipient.prepareCaseCopies();
    const names = (await this.openTechnicianCalIds()).map((record) => record.name);
    await this.checkDeepEqual(
      [names.includes(data.calId), names.includes(data.otherCalId)],
      [true, true],
      `шары ${data.calId} и ${data.otherCalId} технику B до шага 1`,
    );
    await this.waitFor(this.calIdDeleteSharesLink);
  }

  /**
   * Cleanup: восстанавливает шару Cal ID R672350BCA технику B, если её нет.
   */
  async restoreCaseShare(): Promise<void> {
    if (!this.loggedIn) return;
    this.recipientCompanyId ??= await this.readRecipientCompanyId();
    if (this.recipientCompanyId !== undefined && (await this.readCalIdShared())) return;
    await this.restoreCalIdShare();
  }

  /**
   * Шаги 1–3 кейса AA-900878-001: "Delete shares" в записи Cal ID R672350BCA, "Delete" в окне
   * "DELETE SHARES" и поиск профиля и копий в корневой папке Cal ID техника B.
   * @param fixtures Фикстуры кейса: список Cal ID техника A и сессия техника B.
   */
  static async checkCalIdSharesDeleted({
    calIdShareDeletePage: page,
    calIdShareDeleteRecipient: recipient,
    expectedResult,
  }: CalIdShareDeleteFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: "Delete shares" в записи Cal ID R672350BCA.
    await page.click(page.calIdDeleteSharesLink);
    await page.checkText(page.deleteSharesModalTitle, data.deleteSharesModalTitle, expected.modal);

    // Шаг 2: "Delete" в окне "DELETE SHARES".
    const request = ((await page.submitDeleteShares()).postDataJSON() ?? {}) as DeleteSharesRequest;
    await page.checkEqual(
      Number(request.receiverCompanyId),
      page.companyId,
      'receiverCompanyId запроса удаления',
      expected.deleted,
    );
    await page.checkElementCount(page.confirmModal, 0, expected.deleted);
    await page.checkElementCount(page.findCalIdRow(data.calId), 0, expected.deleted);
    const names = (await page.openTechnicianCalIds()).map((record) => record.name);
    await page.checkDeepEqual(
      [names.includes(data.calId), names.includes(data.otherCalId)],
      [false, true],
      `шары ${data.calId} и ${data.otherCalId} в списке техника B после перезагрузки`,
      expected.deleted,
    );
    await page.checkElementCount(page.findCalIdRow(data.calId), 0, expected.deleted);
    await page.checkElementCount(page.findCalIdRow(data.otherCalId), 1, expected.deleted);

    // Шаг 3: корневая папка Cal ID R672350BCA в сессии техника B на вкладках PUBLIC и DRAFT.
    const caseNames = [data.sharedProfile.name, ...Object.values(data.copyNames)];
    const publicRoot = await recipient.openCaseRoot('public');
    for (const name of caseNames)
      await recipient.checkElementCount(recipient.getProfileRow(name), 0, expected.revoked);
    await recipient.checkDeepEqual(
      recipient.findCaseProfiles(publicRoot),
      [],
      'профиль и копии на вкладке PUBLIC техника B',
      expected.revoked,
    );
    const draftRoot = await recipient.openCaseRoot('draft');
    for (const name of caseNames)
      await recipient.checkElementCount(recipient.getProfileRow(name), 0, expected.revoked);
    await recipient.checkDeepEqual(
      recipient.findCaseProfiles(draftRoot),
      [],
      'профиль и копии на вкладке DRAFT техника B',
      expectedResult,
    );
  }
}
