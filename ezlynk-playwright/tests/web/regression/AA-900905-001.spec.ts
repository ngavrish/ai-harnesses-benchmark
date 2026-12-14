import { AutoLynkMultipleVinPage } from '../../../src/pages/AutoLynkMultipleVinPage.js';
import { AUTO_LYNK_MULTIPLE_VIN } from '../../../src/testdata/autoLynkMultipleVin.js';
import { test } from '../../../src/testdata/autoLynkMultipleVinFixtures.js';

/**
 * AA-900905-001. Техник A в визарде "Add lynk" (первый тип машины, план "Receive Only", "VIN")
 * вводит VIN 1FT7W2BT0BEA90501 и через запятую VIN 1FT7W2BT2BEA90502 в одно поле.
 * Expected results: 1.1 открывается визард на шаге "1. SELECT VEHICLE TYPE";
 * 8.1 в окне подтверждения "Number of VINs" равно 2.
 */
test(
  AUTO_LYNK_MULTIPLE_VIN.title,
  AUTO_LYNK_MULTIPLE_VIN.metadata,
  AutoLynkMultipleVinPage.checkCommaSeparatedVins,
);
