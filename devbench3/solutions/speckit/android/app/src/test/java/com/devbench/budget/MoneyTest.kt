package com.devbench.budget

import com.devbench.budget.core.Money
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.math.BigDecimal

class MoneyTest {
    @Test
    fun parsesDecimalInput() {
        assertEquals(1200L, Money.parse("12"))
        assertEquals(1250L, Money.parse("12.5"))
        assertEquals(1250L, Money.parse("12.50"))
        assertEquals(5L, Money.parse("0.05"))
        assertEquals(-300L, Money.parse("-3", allowNegative = true))
        assertNull(Money.parse("-3"))
        assertNull(Money.parse("12.345"))
        assertNull(Money.parse("abc"))
        assertNull(Money.parse(""))
    }

    @Test
    fun formatsMinorUnits() {
        assertEquals("-1234.50", Money.format(-123450))
        assertEquals("0.00", Money.format(0))
        assertEquals("0.05", Money.format(5))
        assertEquals("-0.05", Money.format(-5))
        assertEquals("1000.00", Money.format(100000))
    }

    @Test
    fun convertsHalfAwayFromZero() {
        assertEquals(1L, Money.convert(1, BigDecimal("0.5")))
        assertEquals(-1L, Money.convert(-1, BigDecimal("0.5")))
        assertEquals(920L, Money.convert(1000, BigDecimal("0.92")))
    }
}
