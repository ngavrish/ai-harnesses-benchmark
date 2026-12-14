package com.devbench.budget.core

import java.math.BigDecimal
import java.math.RoundingMode

/** Money helpers: all amounts are integers in minor units (SPEC §2). */
object Money {
    private val re = Regex("^(-)?(\\d{1,15})(?:\\.(\\d{1,2}))?$")

    /** Parses decimal user input (`12`, `12.5`, `12.50`, `-3` if [allowNegative]) into minor units. */
    fun parse(input: String, allowNegative: Boolean = false): Long? {
        val t = input.trim().replace(',', '.')
        val m = re.matchEntire(t) ?: return null
        val neg = m.groupValues[1].isNotEmpty()
        if (neg && !allowNegative) return null
        val whole = m.groupValues[2].toLongOrNull() ?: return null
        val frac = m.groupValues[3].padEnd(2, '0').toLong()
        val v = whole * 100 + frac
        return if (neg) -v else v
    }

    /** Formats minor units as `-1234.50`. */
    fun format(minor: Long): String {
        val neg = minor < 0
        val a = if (neg) -minor else minor
        val s = "${a / 100}.${(a % 100).toString().padStart(2, '0')}"
        return if (neg) "-$s" else s
    }

    fun formatAny(v: Any?): String = when (v) {
        null -> "—"
        is Number -> format(v.toLong())
        is String -> v.toLongOrNull()?.let { format(it) } ?: v
        else -> v.toString()
    }

    /** round(amount × rate), exact, half away from zero. */
    fun convert(amount: Long, rate: BigDecimal): Long =
        BigDecimal.valueOf(amount).multiply(rate).setScale(0, RoundingMode.HALF_UP).toLong()
}
