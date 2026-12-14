import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_BINARY_DOWNLOAD as loginData } from '../testdata/ecuProfileBinaryDownload.js';
import { ECU_PROFILE_RATE_TAG_NOT_OWNER as data } from '../testdata/ecuProfileRateTagNotOwner.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.js';

type RateTagNotOwnerFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateTagNotOwnerFixtures.js').test>[2]
>[0];

/** Рейт-тег чужого профиля в папке Cal ID PUBLIC и подготовка кейса AA-900291-001. */
export class EcuProfileRateTagNotOwnerPage extends EcuProfileCanCommandPage {
  private caseProfileId: number | undefined;

  /**
   * Находит строку профиля в папке Cal ID по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`).first();
  }

  /**
   * Находит строку профиля кейса по id из ответа API списка папки.
   * @returns Локатор строки таблицы.
   */
  get caseRow(): Locator {
    if (this.caseProfileId === undefined) {
      throw new Error(`Профиль ${data.profile.name} не найден в списке PUBLIC`);
    }
    return this.getProfileRowById(this.caseProfileId);
  }

  /**
   * Находит компонент выбора рейт-тега в строке профиля кейса.
   * @returns Локатор компонента рейт-тега.
   */
  get ratePicker(): Locator {
    return this.caseRow.locator('app-ecu-profile-rate-picker');
  }

  /**
   * Находит плашку текущего рейт-тега в строке профиля (без содержимого раскрытого блока).
   * @returns Локатор названия рейт-тега.
   */
  get currentRate(): Locator {
    return this.ratePicker.locator(':scope > div.rate-label app-rate-label-name');
  }

  /**
   * Находит раскрытый блок рейт-тега внутри компонента строки профиля.
   * @returns Локатор раскрытого контейнера.
   */
  get openedRatesContainer(): Locator {
    return this.ratePicker.locator('.rates-container_opened');
  }

  /**
   * Находит сообщение о запрете изменения рейт-тега в раскрытом блоке.
   * @returns Локатор сообщения.
   */
  get restrictMessage(): Locator {
    return this.openedRatesContainer.locator('.restrict-message');
  }

  /**
   * Находит пункты выбора рейт-тега в любом раскрытом дропдауне рейт-тегов страницы; пункты фильтра
   * "Rate" лежат в другом контейнере и не входят.
   * @returns Локатор пунктов выбора.
   */
  get rateItems(): Locator {
    return this.page.locator('.rates-container_opened .rate-item');
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN. После "Access now" стенд иногда
   * застревает на транзитном "/", поэтому ждём только ухода с onboarding: папка открывается
   * следующим переходом по прямому адресу.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = loginData.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: loginData.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: loginData.loginTimeoutMs });
    });
    const { onboarding } = loginData.routes;
    if (!this.page.url().includes(onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${onboarding}]`, async () => {
      await this.page.waitForURL((url) => !url.pathname.startsWith(onboarding), {
        timeout: loginData.loginTimeoutMs,
        waitUntil: 'commit',
      });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, папка Cal ID PUBLIC, профиль кейса в списке API
   * и его рейт-тег "Rate C" в таблице.
   */
  async prepareRateTagNotOwnerCase(): Promise<void> {
    await this.logIn();
    const { profiles = [] } = await this.openFolder('public');
    await this.checkUrl(this.page, new RegExp(`/wp/ecuProfile/list/public/${data.calId}(\\?|$)`));
    const matches = profiles.filter((item) => item.name === data.profile.name);
    const [profile] = matches;
    if (!profile || matches.length !== 1) {
      throw new Error(
        `Профилей "${data.profile.name}" в списке PUBLIC ${data.calId}: ${matches.length}`,
      );
    }
    this.caseProfileId = profile.id;
    await this.waitFor(this.caseRow);
    await this.checkText(this.currentRate, data.profile.rate);
  }

  /**
   * Сценарий AA-900291-001: нажатие рейт-тега чужого профиля показывает сообщение о запрете
   * и не открывает список выбора рейт-тегов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateTagNotOwner({
    rateTagNotOwnerPage: page,
    expectedResult,
  }: RateTagNotOwnerFixtures): Promise<void> {
    // Шаг 1: нажать плашку рейт-тега "Rate C".
    await page.click(page.currentRate);

    // Проверка 1.1: рядом с рейт-тегом сообщение о запрете изменения.
    await page.checkVisibility(page.restrictMessage, data.expected.restrictTooltip);
    await page.checkText(page.restrictMessage, data.restrictMessage, data.expected.restrictTooltip);

    // Проверка 1.2: ни в одном раскрытом дропдауне рейт-тегов нет пунктов выбора. Сообщение и пункты рендерятся
    // одним шаблоном, поэтому после появления сообщения подсчёт не зависит от гонки.
    await page.checkElementCount(page.rateItems, 0, expectedResult);
  }
}
