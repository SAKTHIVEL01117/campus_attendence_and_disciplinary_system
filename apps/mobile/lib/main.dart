import 'package:material_ui/material_ui.dart';
import 'core/theme/app_theme.dart';
import 'features/attendance/presentation/barcode_test_screen.dart';

void main() {
  runApp(const CampusApp());
}

class CampusApp extends StatelessWidget {
  const CampusApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Campus Attendance & Discipline',
      theme: buildAppTheme(Brightness.light),
      darkTheme: buildAppTheme(Brightness.dark),
      themeMode: ThemeMode.system,
      home: const BarcodeTestScreen(),
    );
  }
}
