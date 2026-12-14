package com.devbench.budget

import com.devbench.budget.data.Money
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MoneyTest {
    @Test
    fun parsesDecimals() {
        assertEquals(1200L, Money.parse("12"))
        assertEquals(1250L, Money.parse("12.5"))
        assertEquals(1250L, Money.parse("12.50"))
        assertEquals(-123450L, Money.parse("-1234.50", allowNegative = true))
        assertNull(Money.parse("-1", allowNegative = false))
        assertNull(Money.parse("1.234"))
        assertNull(Money.parse("abc"))
        assertNull(Money.parse(""))
    }

    @Test
    fun formats() {
        assertEquals("-1234.50", Money.format(-123450))
        assertEquals("0.05", Money.format(5))
        assertEquals("0.00", Money.format(0))
        assertEquals("-0.05", Money.format(-5))
        assertEquals("1000.00", Money.format(100000))
    }

    @Test
    fun convertsHalfAwayFromZero() {
        assertEquals(1L, Money.convert(1, "0.500000"))
        assertEquals(-1L, Money.convert(-1, "0.500000"))
        assertEquals(920L, Money.convert(1000, "0.920000"))
    }
}
