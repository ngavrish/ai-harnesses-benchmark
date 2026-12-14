package com.devbench.budget.core

import java.math.BigDecimal
import java.math.RoundingMode

/** Money helpers: amounts are integers in minor units (SPEC §2). */
object Money {
    private val INPUT = Regex("^(-)?(\\d+)(?:\\.(\\d{1,2}))?$")

    /** `123450` → `1234.50`, `-5` → `-0.05`. */
    fun format(minor: Long): String {
        val neg = minor < 0
        val abs = if (neg) -minor else minor
        val frac = (abs % 100).toString().padStart(2, '0')
        return (if (neg) "-" else "") + (abs / 100) + "." + frac
    }

    fun format(minor: Number?): String = if (minor == null) "—" else format(minor.toLong())

    /**
     * Parses a decimal amount (`12`, `12.5`, `12.50`) into minor units.
     * A leading minus is accepted only when [allowNegative]. Returns null when invalid.
     */
    fun parse(input: String, allowNegative: Boolean = false): Long? {
        val m = INPUT.matchEntire(input.trim()) ?: return null
        val neg = m.groupValues[1] == "-"
        if (neg && !allowNegative) return null
        val whole = m.groupValues[2]
        if (whole.length > 15) return null
        val frac = m.groupValues[3].padEnd(2, '0')
        val v = whole.toLong() * 100 + frac.toLong()
        return if (neg) -v else v
    }

    /** round(amount × rate), half away from zero, exact. */
    fun convert(amount: Long, rate: String): Long {
        return BigDecimal(amount).multiply(BigDecimal(rate)).setScale(0, RoundingMode.HALF_UP).longValueExact()
    }
}
