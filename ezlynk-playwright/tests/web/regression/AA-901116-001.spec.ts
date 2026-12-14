import { SupportedVehiclesDiscountPage } from '../../../src/pages/SupportedVehiclesDiscountPage.js';
import { SUPPORTED_VEHICLES_DISCOUNT } from '../../../src/testdata/supportedVehiclesDiscount.js';
import { test } from '../../../src/testdata/supportedVehiclesDiscountFixtures.js';

/**
 * AA-901116-001. Администратор загружает файл Supported Vehicles со скидкой для Cal ID
 * F_SUPERDUTY_1112_67LCA ("select a file" → файл → "Submit"); техник A во втором браузере открывает
 * "Supported Vehicles" и находит этот Cal ID.
 * Expected results:
 * 4.1 слева от новой цены со скидкой отображается старая перечёркнутая цена.
 * Preconditions (фикстура): вход администратора, страница "Supported Vehicles" администратора,
 * файлы кейса собраны из текущей конфигурации стенда, техник A во второй сессии на "Customers".
 * Cleanup (фикстура): загрузка исходного файла на странице администратора.
 */
test(
  SUPPORTED_VEHICLES_DISCOUNT.title,
  SUPPORTED_VEHICLES_DISCOUNT.metadata,
  SupportedVehiclesDiscountPage.checkOldCalIdDiscount,
);
