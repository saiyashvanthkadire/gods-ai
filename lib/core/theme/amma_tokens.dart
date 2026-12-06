import 'package:flutter/material.dart';

@immutable
class AmmaTokens extends ThemeExtension<AmmaTokens> {
  const AmmaTokens({
    required this.canvas,
    required this.textPrimary,
    required this.textSecondary,
    required this.success,
    required this.warning,
    required this.trackBg,
    required this.alarmSurface,
    required this.focusRing,
  });

  final Color canvas;
  final Color textPrimary;
  final Color textSecondary;
  final Color success;
  final Color warning;
  final Color trackBg;
  final Color alarmSurface;
  final Color focusRing;

  static const light = AmmaTokens(
    canvas: Color(0xFFEFE3D3),
    textPrimary: Color(0xFF3B2A24),
    textSecondary: Color(0xFF6B554B),
    success: Color(0xFF4F7A57),
    warning: Color(0xFFB8452E),
    trackBg: Color(0xFFE6D6C8),
    alarmSurface: Color(0xFF3A1F18),
    focusRing: Color(0xFF7A2C1C),
  );

  static const dark = AmmaTokens(
    canvas: Color(0xFF241A17),
    textPrimary: Color(0xFFFFF6EC),
    textSecondary: Color(0xFFD4BEB2),
    success: Color(0xFF9BC59D),
    warning: Color(0xFFFF9B82),
    trackBg: Color(0xFF554139),
    alarmSurface: Color(0xFF3A1F18),
    focusRing: Color(0xFFFFB29C),
  );

  @override
  AmmaTokens copyWith({
    Color? canvas,
    Color? textPrimary,
    Color? textSecondary,
    Color? success,
    Color? warning,
    Color? trackBg,
    Color? alarmSurface,
    Color? focusRing,
  }) => AmmaTokens(
    canvas: canvas ?? this.canvas,
    textPrimary: textPrimary ?? this.textPrimary,
    textSecondary: textSecondary ?? this.textSecondary,
    success: success ?? this.success,
    warning: warning ?? this.warning,
    trackBg: trackBg ?? this.trackBg,
    alarmSurface: alarmSurface ?? this.alarmSurface,
    focusRing: focusRing ?? this.focusRing,
  );

  @override
  AmmaTokens lerp(ThemeExtension<AmmaTokens>? other, double t) {
    if (other is! AmmaTokens) return this;
    return AmmaTokens(
      canvas: Color.lerp(canvas, other.canvas, t)!,
      textPrimary: Color.lerp(textPrimary, other.textPrimary, t)!,
      textSecondary: Color.lerp(textSecondary, other.textSecondary, t)!,
      success: Color.lerp(success, other.success, t)!,
      warning: Color.lerp(warning, other.warning, t)!,
      trackBg: Color.lerp(trackBg, other.trackBg, t)!,
      alarmSurface: Color.lerp(alarmSurface, other.alarmSurface, t)!,
      focusRing: Color.lerp(focusRing, other.focusRing, t)!,
    );
  }
}

extension AmmaThemeContext on BuildContext {
  AmmaTokens get amma => Theme.of(this).extension<AmmaTokens>()!;
}
