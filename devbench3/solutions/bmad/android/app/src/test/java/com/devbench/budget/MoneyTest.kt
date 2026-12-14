package com.devbench.budget

import com.devbench.budget.core.Money
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MoneyTest {
    @Test
    fun formats() {
        assertEquals("1234.50", Money.format(123450L))
        assertEquals("-0.05", Money.format(-5L))
        assertEquals("0.00", Money.format(0L))
        assertEquals("-1234.50", Money.format(-123450L))
        assertEquals("—", Money.format(null as Number?))
    }

    @Test
    fun parses() {
        assertEquals(1200L, Money.parse("12"))
        assertEquals(1250L, Money.parse("12.5"))
        assertEquals(1250L, Money.parse("12.50"))
        assertEquals(-300L, Money.parse("-3", allowNegative = true))
        assertNull(Money.parse("-3"))
        assertNull(Money.parse("1.234"))
        assertNull(Money.parse("abc"))
        assertNull(Money.parse(""))
        assertNull(Money.parse("1,5"))
    }

    @Test
    fun convertsHalfAwayFromZero() {
        assertEquals(1L, Money.convert(1, "0.5"))
        assertEquals(-1L, Money.convert(-1, "0.5"))
        assertEquals(92L, Money.convert(100, "0.920000"))
        assertEquals(1000L, Money.convert(1000, "1"))
    }
}
