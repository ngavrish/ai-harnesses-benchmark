import { test } from '@playwright/test';
import { CONFIRMED_FLEET_MANAGER_ACCESS as data } from '../testdata/confirmedFleetManagerAccess.js';
import { ConfirmedTechnicianAccessPage } from './ConfirmedTechnicianAccessPage.js';
import type { UserAccount } from './GuestTechnicianRegistrationPage.js';

type ConfirmedFleetManagerAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/confirmedFleetManagerAccessFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK", страница выбора портала и портал флит-менеджера кейса AA-900063-002.
 * Preconditions те же, что в AA-900063-001 (отдельный контекст: подтверждённый логин, аккаунт техника
 * через форму "Fill in to complete the registration", "Access now" в FLEET MANAGER и выход);
 * шаги входа и "Access now" в FLEET MANAGER выполняются в новом контексте.
 */
export class ConfirmedFleetManagerAccessPage extends ConfirmedTechnicianAccessPage {
  /** Строит адрес кейса (+aa900063-fm-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Блок FLEET MANAGER страницы выбора портала. */
  protected override readonly caseMode = 'fleetmanager';

  /** Id аккаунтов флит-менеджера пользователя до нажатия "Access now". */
  private fleetManagerAccountIds: number[] = [];

  /**
   * Читает аккаунты флит-менеджера пользователя.
   * @returns Аккаунты с ролью флит-менеджера (eldFleetManager*).
   */
  async readFleetManagerAccounts(): Promise<UserAccount[]> {
    return (await this.readUserAccounts()).filter((account) =>
      (account.roleRealm?.alias ?? '').startsWith(data.fleetManagerRolePrefix),
    );
  }

  /**
   * Шаг 4: запоминает аккаунты флит-менеджера, созданные в Preconditions, нажимает "Access now"
   * в блоке FLEET MANAGER и дожидается портала флит-менеджера ("Logs").
   */
  async openFleetManagerAccess(): Promise<void> {
    const accounts = await this.readFleetManagerAccounts();
    if (accounts.length === 0)
      throw new Error('У пользователя нет аккаунта флит-менеджера из Preconditions');
    this.fleetManagerAccountIds = accounts.map((account) => account.id ?? 0);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.getAccessNowButton('fleetmanager'));
    await this.logsLink.waitFor({ timeout: data.pageLoadTimeoutMs });
  }

  /**
   * Проверки 4.1: открыт портал флит-менеджера ("Logs"), у пользователя тот же аккаунт флит-менеджера,
   * что до нажатия, — подтверждённый и подписанный Email кейса.
   * Заголовок портала проверяет сценарий кейса последним ассертом.
   */
  async checkFleetManagerAccount(): Promise<void> {
    const expected = data.expected.fleetManagerPortal;
    await this.checkUrl(this.page, data.logsUrl, {}, expected);
    await this.checkVisibility(this.logsLink, expected);
    const accounts = await this.readFleetManagerAccounts();
    await this.checkEqual(
      accounts.map((account) => account.id ?? 0).join(','),
      this.fleetManagerAccountIds.join(','),
      'Id аккаунтов флит-менеджера пользователя',
      expected,
    );
    const email = this.email.toLowerCase();
    await this.checkEqual(
      accounts.every(
        (account) =>
          account.isConfirmed === true && account.masterSignature?.toLowerCase() === email,
      ),
      true,
      'Аккаунт флит-менеджера подтверждён и подписан Email кейса',
      expected,
    );
  }

  /**
   * Cleanup: из портала флит-менеджера выходит через меню пользователя, затем базовая уборка
   * (выход со страницы выбора портала или сброс сессии, контекст регистрации, письма).
   */
  override async cleanCase(): Promise<void> {
    if (!this.page.isClosed() && (await this.logsLink.isVisible())) {
      await test.step(`Открыть меню пользователя портала флит-менеджера [адрес=${this.page.url()}]`, () =>
        this.logOutOfFleetManagerPortal());
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900063-002: пользователь с подтверждёнными аккаунтами техника и флит-менеджера входит
   * в новом профиле браузера и на странице выбора портала нажимает "Access now" в FLEET MANAGER —
   * открывается портал флит-менеджера с его подтверждённым аккаунтом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfirmedFleetManagerAccess({
    confirmedFleetManagerAccessPage: login,
    expectedResult,
  }: ConfirmedFleetManagerAccessFixtures): Promise<void> {
    await login.submitCaseLogin();
    await login.openFleetManagerAccess();
    await login.checkFleetManagerAccount();
    await login.checkText(login.portalTitle, data.fleetManagerPortalTitle, expectedResult);
  }
}
