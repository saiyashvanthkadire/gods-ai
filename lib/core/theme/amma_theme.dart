import 'package:flutter/material.dart';

import 'amma_tokens.dart';

abstract final class AmmaTheme {
  static const _terracotta = Color(0xFFB8452E);
  static const _cream = Color(0xFFFFF6EC);
  static const _outline = Color(0xFFD9C5B5);
  static const _ink = Color(0xFF3B2A24);

  static ThemeData light() => _build(Brightness.light);
  static ThemeData dark() => _build(Brightness.dark);

  static ThemeData _build(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    final scheme = ColorScheme.fromSeed(
      seedColor: _terracotta,
      brightness: brightness,
      primary: isDark ? const Color(0xFFFF9B82) : _terracotta,
      onPrimary: isDark ? const Color(0xFF35140C) : Colors.white,
      surface: isDark ? const Color(0xFF2B211D) : Colors.white,
      onSurface: isDark ? _cream : _ink,
      error: const Color(0xFFB3261E),
    );
    final textTheme = (isDark ? Typography.whiteMountainView : Typography.blackMountainView)
        .apply(fontFamily: 'Inter', bodyColor: scheme.onSurface, displayColor: scheme.onSurface)
        .copyWith(
          displayLarge: const TextStyle(fontSize: 54, fontWeight: FontWeight.w800, height: 1.5),
          headlineSmall: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, height: 1.35),
          titleLarge: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, height: 1.4),
          bodyLarge: const TextStyle(fontSize: 16, height: 1.5),
          bodyMedium: const TextStyle(fontSize: 14, height: 1.5),
          labelSmall: const TextStyle(fontSize: 12, height: 1.5),
        );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: isDark ? const Color(0xFF1F1714) : _cream,
      canvasColor: isDark ? const Color(0xFF1F1714) : _cream,
      textTheme: textTheme,
      visualDensity: VisualDensity.standard,
      extensions: [isDark ? AmmaTokens.dark : AmmaTokens.light],
      cardTheme: CardThemeData(
        color: scheme.surface,
        elevation: 1,
        shadowColor: const Color(0x263B2A24),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        margin: EdgeInsets.zero,
      ),
      dividerTheme: const DividerThemeData(color: _outline, thickness: 1),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: scheme.surface,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: _outline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: scheme.primary, width: 2),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(fontWeight: FontWeight.w700),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48), shape: const StadiumBorder()),
      ),
      chipTheme: ChipThemeData(
        shape: const StadiumBorder(),
        side: BorderSide(color: isDark ? const Color(0xFF806A5F) : _outline),
      ),
      focusColor: isDark ? AmmaTokens.dark.focusRing : AmmaTokens.light.focusRing,
    );
  }
}
