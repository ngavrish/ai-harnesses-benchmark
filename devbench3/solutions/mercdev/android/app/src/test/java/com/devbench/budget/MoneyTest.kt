package com.devbench.budget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MoneyTest {
    @Test
    fun formatsAndParses() {
        assertEquals("-1234.50", Money.fmt(-123450))
        assertEquals("0.05", Money.fmt(5))
        assertEquals(1250L, Money.parse("12.5"))
        assertEquals(-300L, Money.parse("-3", allowNeg = true))
        assertNull(Money.parse("-3"))
        assertNull(Money.parse("1.234"))
        assertEquals("Plan limit reached: accounts", paywallText("PLAN_LIMIT", "accounts"))
    }
}
