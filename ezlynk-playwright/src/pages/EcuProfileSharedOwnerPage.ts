import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_SHARED_OWNER as data } from '../testdata/ecuProfileSharedOwner.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type SharedOwnerFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSharedOwnerFixtures.js').test>[2]
>[0];

type ListedProfile = { id: number; name: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Отбирает из списка профили с именем профиля кейса.
 * @param items Профили папки Cal ID.
 * @returns Профили с точным именем "AAT-REAL B rated".
 */
function extractCaseProfiles(items: ListedProfile[]): ListedProfile[] {
  return items.filter((item) => item.name === data.profileName);
}

/** Вкладка INFO расшаренного public-профиля "AAT-REAL B rated" кейса AA-900335-001. */
export class EcuProfileSharedOwnerPage extends EcuProfileCreationPage {
  /**
   * Находит подпись поля вкладки INFO по точному тексту.
   * @param label Подпись поля.
   * @returns Локатор подписи поля.
   */
  getInfoKey(label: string): Locator {
    return this.page.locator('app-pair-key', { hasText: formatExactText(label) });
  }

  /**
   * Находит подписи полей группы INFO, в которой есть поле "Cal ID".
   * @returns Локатор подписей полей группы.
   */
  get calIdGroupKeys(): Locator {
    return this.calIdGroup.locator('app-pair-key');
  }

  /**
   * Находит группу полей INFO, в которой есть поле "Cal ID".
   * @returns Локатор группы полей.
   */
  get calIdGroup(): Locator {
    return this.page
      .locator('app-pair-group')
      .filter({ has: this.getInfoKey(data.keys.calId) })
      .first();
  }

  /**
   * Находит подпись поля группы "Cal ID" по точному тексту.
   * @param label Подпись поля.
   * @returns Локатор подписи поля внутри группы.
   */
  getGroupKey(label: string): Locator {
    return this.calIdGroupKeys.filter({ hasText: formatExactText(label) }).first();
  }

  /**
   * Находит значение поля "Owner" в группе полей "Cal ID" вкладки INFO.
   * @returns Локатор содержимого поля.
   */
  get ownerValue(): Locator {
    return this.calIdGroup
      .locator('app-pair')
      .filter({ has: this.getInfoKey(data.keys.owner) })
      .locator('app-pair-content')
      .first();
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Читает все профили PUBLIC папки Cal ID через API списка в контексте страницы.
   * @returns Профили корневой папки Cal ID.
   */
  async readPublicProfiles(): Promise<ListedProfile[]> {
    const path = `${data.api.publicList}${data.api.listQuery}`;
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        // Метка времени и no-store исключают кэшированный список.
        const response = await fetch(`${url}&t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: ListedProfile[] };
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Читает подписи полей группы INFO, начиная с "Cal ID", после отрисовки всей группы
   * (последнее поле группы — "Rate").
   * @returns Три подписи подряд, начиная с "Cal ID"; без "Cal ID" — все подписи группы.
   */
  async readKeysFromCalId(): Promise<string[]> {
    await this.waitForSlowElement(this.getGroupKey(data.keys.source));
    await this.waitForSlowElement(this.getGroupKey(data.keys.rate));
    const keys = (await this.calIdGroupKeys.allTextContents()).map((text) => text.trim());
    const start = keys.indexOf(data.keys.calId);
    return start < 0 ? keys : keys.slice(start, start + 3);
  }

  /**
   * Выполняет Preconditions: вход техником A, поиск id профиля "AAT-REAL B rated" по имени
   * в ответе списка PUBLIC и стартовая страница — вкладка INFO этого профиля.
   */
  async prepareSharedOwnerCase(): Promise<void> {
    await this.logIn();
    const { profiles = [] } = await this.openFolder('public');
    // Страница списка отдаёт не все профили — при отсутствии имени читается полный список.
    let matches = extractCaseProfiles(profiles);
    if (matches.length === 0) matches = extractCaseProfiles(await this.readPublicProfiles());
    const [profile] = matches;
    if (!profile || matches.length !== 1)
      throw new Error(
        `Ожидался один профиль ${data.profileName} в PUBLIC ${data.calId}, найдено ${matches.length}`,
      );
    await this.openRoute(`${data.routes.publicFolder}/profile/${profile.id}/info`);
    await this.waitForSlowElement(
      this.breadcrumbLast.filter({ hasText: formatExactText(data.profileName) }),
    );
  }

  /**
   * Сценарий AA-900335-001: порядок полей INFO "Cal ID" → "Owner" → "Source" и значение "Owner".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedProfileOwner({
    sharedOwnerPage: page,
    expectedResult,
  }: SharedOwnerFixtures): Promise<void> {
    // Шаг 1: порядок полей в верхней части вкладки INFO.
    const keys = await page.readKeysFromCalId();
    await page.checkDeepEqual(
      keys,
      [data.keys.calId, data.keys.owner, data.keys.source],
      'подписи полей INFO начиная с "Cal ID"',
      data.expected.order,
    );
    await page.checkText(page.ownerValue, formatExactText(data.ownerName), expectedResult);
  }
}
