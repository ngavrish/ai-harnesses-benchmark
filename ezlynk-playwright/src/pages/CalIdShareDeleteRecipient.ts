import { test, type Page } from '@playwright/test';
import { CAL_ID_SHARE_DELETE as data } from '../testdata/calIdShareDelete.js';
import { ProfileUnshareRecipientTechnician } from './ProfileUnshareRecipientTechnician.w4.js';

/**
 * Техник B ("AAT-ECU Tech B", {{TECH_B_EMAIL}}) кейса AA-900878-001 в отдельной сессии браузера:
 * копии профиля "AAT-REAL RAM 4MB", корневая папка Cal ID R672350BCA и остаток "Uses left: N".
 */
export class CalIdShareDeleteRecipient extends ProfileUnshareRecipientTechnician {
  /** Остаток uses расшаренного профиля до шага 1; без него Cleanup не сверяет остаток. */
  private usesLeftBefore: string | undefined;

  /**
   * Связывает техника B с браузерной страницей и данными кейса AA-900878-001.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(page: Page) {
    super(page, data);
  }

  /**
   * Читает текст "Uses left: N" расшаренного профиля в открытой корневой папке Cal ID.
   * @returns Текст остатка uses без пробелов по краям.
   */
  async readUsesLeftText(): Promise<string> {
    const locator = this.getOwnerUsesLeft(data.sharedProfile.name);
    return test.step(`Прочитать остаток uses [профиль=${data.sharedProfile.name}]`, async () => {
      await locator.waitFor();
      return (await locator.innerText()).trim();
    });
  }

  /**
   * Preconditions техника B: public- и draft-копии "AAT-REAL RAM 4MB"; остаток "Uses left: N"
   * расшаренного профиля запоминается (общий TECH_B: значение на стенде меняют другие кейсы).
   */
  override async prepareCaseCopies(): Promise<void> {
    await super.prepareCaseCopies();
    const usesLeft = await this.readUsesLeftText();
    await this.checkPattern(usesLeft, data.usesLeftPattern, 'остаток uses до шага 1');
    this.usesLeftBefore = usesLeft;
  }

  /**
   * Cleanup техника B: после восстановления шары у "AAT-REAL RAM 4MB" прежний остаток "Uses left: N".
   */
  async checkUsesRestored(): Promise<void> {
    const before = this.usesLeftBefore;
    if (before === undefined) return;
    await this.openCaseRoot('public');
    await this.checkText(
      this.getOwnerUsesLeft(data.sharedProfile.name),
      new RegExp(`^\\s*${before}\\s*$`),
    );
  }
}
