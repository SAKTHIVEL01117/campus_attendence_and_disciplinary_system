import 'package:material_ui/material_ui.dart';

class StatusStyle {
  const StatusStyle({required this.fg, required this.bg});
  final Color fg;
  final Color bg;
}

@immutable
class StatusColors extends ThemeExtension<StatusColors> {
  const StatusColors({
    required this.success,
    required this.warning,
    required this.danger,
    required this.info,
    required this.hold,
    required this.severe,
    required this.neutral,
  });

  final StatusStyle success;
  final StatusStyle warning;
  final StatusStyle danger;
  final StatusStyle info;
  final StatusStyle hold;
  final StatusStyle severe;
  final StatusStyle neutral;

  static const light = StatusColors(
    success: StatusStyle(fg: Color(0xFF15803D), bg: Color(0xFFDCFCE7)),
    warning: StatusStyle(fg: Color(0xFFB45309), bg: Color(0xFFFEF3C7)),
    danger: StatusStyle(fg: Color(0xFFB91C1C), bg: Color(0xFFFEE2E2)),
    info: StatusStyle(fg: Color(0xFF0369A1), bg: Color(0xFFE0F2FE)),
    hold: StatusStyle(fg: Color(0xFF6D28D9), bg: Color(0xFFEDE9FE)),
    severe: StatusStyle(fg: Color(0xFFC2410C), bg: Color(0xFFFFEDD5)),
    neutral: StatusStyle(fg: Color(0xFF475569), bg: Color(0xFFF1F5F9)),
  );

  static const dark = StatusColors(
    success: StatusStyle(fg: Color(0xFF4ADE80), bg: Color(0x264ADE80)),
    warning: StatusStyle(fg: Color(0xFFFBBF24), bg: Color(0x26FBBF24)),
    danger: StatusStyle(fg: Color(0xFFF87171), bg: Color(0x26F87171)),
    info: StatusStyle(fg: Color(0xFF38BDF8), bg: Color(0x2638BDF8)),
    hold: StatusStyle(fg: Color(0xFFA78BFA), bg: Color(0x26A78BFA)),
    severe: StatusStyle(fg: Color(0xFFFB923C), bg: Color(0x26FB923C)),
    neutral: StatusStyle(fg: Color(0xFF94A3B8), bg: Color(0x2694A3B8)),
  );

  @override
  StatusColors copyWith({
    StatusStyle? success,
    StatusStyle? warning,
    StatusStyle? danger,
    StatusStyle? info,
    StatusStyle? hold,
    StatusStyle? severe,
    StatusStyle? neutral,
  }) {
    return StatusColors(
      success: success ?? this.success,
      warning: warning ?? this.warning,
      danger: danger ?? this.danger,
      info: info ?? this.info,
      hold: hold ?? this.hold,
      severe: severe ?? this.severe,
      neutral: neutral ?? this.neutral,
    );
  }

  @override
  StatusColors lerp(ThemeExtension<StatusColors>? other, double t) => this;
}

ThemeData buildAppTheme(Brightness brightness) {
  final isDark = brightness == Brightness.dark;

  final scheme = isDark
      ? const ColorScheme(
          brightness: Brightness.dark,
          primary: Color(0xFF60A5FA),
          onPrimary: Color(0xFF0B1220),
          secondary: Color(0xFF38BDF8),
          onSecondary: Color(0xFF0B1220),
          error: Color(0xFFF87171),
          onError: Color(0xFF0B1220),
          surface: Color(0xFF121A2B),
          onSurface: Color(0xFFE5E9F2),
          outline: Color(0xFF33425F),
          outlineVariant: Color(0xFF243049),
        )
      : const ColorScheme(
          brightness: Brightness.light,
          primary: Color(0xFF1E3A8A),
          onPrimary: Color(0xFFFFFFFF),
          secondary: Color(0xFF0EA5E9),
          onSecondary: Color(0xFF0B1220),
          error: Color(0xFFB91C1C),
          onError: Color(0xFFFFFFFF),
          surface: Color(0xFFFFFFFF),
          onSurface: Color(0xFF0F172A),
          outline: Color(0xFFCBD5E1),
          outlineVariant: Color(0xFFE2E8F0),
        );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    fontFamily: 'Inter',
    scaffoldBackgroundColor:
        isDark ? const Color(0xFF0B1220) : const Color(0xFFF8FAFC),
    cardTheme: CardThemeData(
      color: scheme.surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: scheme.outlineVariant),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: BorderSide(color: scheme.outline),
      ),
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
    ),
    extensions: <ThemeExtension<dynamic>>[
      isDark ? StatusColors.dark : StatusColors.light,
    ],
  );
}
