package org.carecompass.android.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object CareCompassColors {
    val Ink = Color(0xFF15171C)
    val InkMuted = Color(0xAD15171C)
    val InkBorder = Color(0x3315171C)
    val InkLine = Color(0x2415171C)
    val InkWash = Color(0x0F15171C)
    val Paper = Color(0xFFFFFFFF)
    val Surface = Color(0xFFF6F6F4)
    val SurfaceElevated = Color(0xFFECECE7)
    val Accent = Color(0xFFF5C400)
    val AccentSoft = Color(0xFFFFF5CC)

    val PassGreen = Color(0xFF15803D)
    val PassGreenBg = Color(0xFFDCFCE7)
    val WarnAmber = Color(0xFFB45309)
    val WarnAmberBg = Color(0xFFFEF3C7)
    val FailRed = Color(0xFFDC2626)
    val FailRedBg = Color(0xFFFEE2E2)
    val ClinicBlue = Color(0xFF0284C7)
    val ClinicBlueBg = Color(0xFFE0F2FE)
}

private val LightColors = lightColorScheme(
    primary = CareCompassColors.Ink,
    onPrimary = CareCompassColors.Paper,
    primaryContainer = CareCompassColors.Accent,
    onPrimaryContainer = CareCompassColors.Ink,
    secondary = CareCompassColors.ClinicBlue,
    onSecondary = CareCompassColors.Paper,
    secondaryContainer = CareCompassColors.Surface,
    onSecondaryContainer = CareCompassColors.Ink,
    background = CareCompassColors.Paper,
    onBackground = CareCompassColors.Ink,
    surface = CareCompassColors.Paper,
    onSurface = CareCompassColors.Ink,
    surfaceVariant = CareCompassColors.Surface,
    onSurfaceVariant = CareCompassColors.InkMuted,
    outline = CareCompassColors.InkBorder,
    outlineVariant = CareCompassColors.InkLine,
    error = CareCompassColors.FailRed,
    onError = CareCompassColors.Paper,
    errorContainer = CareCompassColors.FailRedBg,
    onErrorContainer = Color(0xFF7F1D1D),
)

private val CareCompassTypography = Typography(
    headlineSmall = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 21.sp,
        lineHeight = 27.sp,
        letterSpacing = (-0.3).sp,
    ),
    titleLarge = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
        letterSpacing = (-0.2).sp,
    ),
    titleMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 21.sp,
    ),
    bodyMedium = TextStyle(
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodySmall = TextStyle(
        fontWeight = FontWeight.Normal,
        fontSize = 12.5.sp,
        lineHeight = 18.sp,
    ),
    labelMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
    labelSmall = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 10.5.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.4.sp,
    ),
)

@Composable
fun CareCompassTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightColors,
        typography = CareCompassTypography,
        content = content,
    )
}
