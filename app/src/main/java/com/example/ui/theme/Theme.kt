package com.example.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

private val DarkColorScheme = darkColorScheme(
    primary = EmeraldPrimaryDark,
    onPrimary = Color(0xFF003824),
    primaryContainer = EmeraldDark,
    onPrimaryContainer = EmeraldLightContainer,
    secondary = MintSecondary,
    onSecondary = Color(0xFF003824),
    secondaryContainer = OutgoingBubbleDark,
    onSecondaryContainer = Color(0xFFD9FDD3),
    tertiary = SkyReadBlue,
    background = DarkCanvas,
    onBackground = Color(0xFFE9EDEF),
    surface = DarkSurface,
    onSurface = Color(0xFFE9EDEF),
    surfaceVariant = DarkSurfaceContainer,
    onSurfaceVariant = Color(0xFF8696A0),
    outline = OutlineDark
)

private val LightColorScheme = lightColorScheme(
    primary = EmeraldPrimary,
    onPrimary = Color.White,
    primaryContainer = EmeraldLightContainer,
    onPrimaryContainer = OnEmeraldContainer,
    secondary = MintSecondary,
    onSecondary = Color.White,
    secondaryContainer = MintContainer,
    onSecondaryContainer = OnMintContainer,
    tertiary = SkyReadBlue,
    background = WarmCanvas,
    onBackground = Color(0xFF111B21),
    surface = SurfaceWhite,
    onSurface = Color(0xFF111B21),
    surfaceVariant = SurfaceVariantLight,
    onSurfaceVariant = Color(0xFF54656F),
    outline = OutlineLight
)

@Composable
fun ZapChatTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit
) {
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val context = LocalContext.current
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        darkTheme -> DarkColorScheme
        else -> LightColorScheme
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}
