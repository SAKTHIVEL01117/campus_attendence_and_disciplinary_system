import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'core/api/api_client.dart';
import 'core/auth/token_storage.dart';
import 'core/router/app_router.dart';
import 'core/sync/offline_db.dart';
import 'core/sync/offline_queue.dart';
import 'core/theme/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final storage = TokenStorage();
  final client = ApiClient(storage);
  final db = OfflineDatabase.open();
  final queue = OfflineScanQueue(client, db: db);
  await queue.hydrateFromDb();
  final router = buildAppRouter(null, queue: queue);
  runApp(CampusApp(router: router));
}

class CampusApp extends StatelessWidget {
  const CampusApp({super.key, this.router});

  final GoRouter? router;

  @override
  Widget build(BuildContext context) {
    final activeRouter = router ?? buildAppRouter(null);
    return MaterialApp.router(
      title: 'Campus Attendance & Discipline',
      theme: buildAppTheme(Brightness.light),
      darkTheme: buildAppTheme(Brightness.dark),
      themeMode: ThemeMode.system,
      routerConfig: activeRouter,
    );
  }
}
