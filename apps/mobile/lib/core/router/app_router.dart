import 'package:go_router/go_router.dart';
import '../../core/sync/offline_queue.dart';
import '../../features/attendance/presentation/barcode_test_screen.dart';
import '../../features/attendance/presentation/scanner_screen.dart';
import '../../features/cards/presentation/temp_pass_card.dart';
import '../../features/gate/presentation/gate_result_card.dart';
import '../../features/issues/presentation/raise_issue_screen.dart';

String defaultRouteForRole(String? role) {
  switch (role) {
    case 'student':
      return '/student/card';
    case 'security':
      return '/gate';
    case 'staff':
    case 'hod':
    case 'campus_admin':
    case 'super_admin':
      return '/staff/issues/new';
    default:
      return '/barcode-test';
  }
}

bool isRouteAllowedForRole(String path, String? role) {
  if (path == '/barcode-test') return true;
  if (path.startsWith('/student')) return role == 'student';
  if (path.startsWith('/staff')) {
    return role == 'staff' ||
        role == 'hod' ||
        role == 'campus_admin' ||
        role == 'super_admin';
  }
  if (path.startsWith('/gate')) {
    return role == 'security' ||
        role == 'staff' ||
        role == 'hod' ||
        role == 'campus_admin' ||
        role == 'super_admin';
  }
  return false;
}

GoRouter buildAppRouter(String? role, {OfflineScanQueue? queue}) {
  return GoRouter(
    initialLocation: defaultRouteForRole(role),
    redirect: (_, state) {
      if (!isRouteAllowedForRole(state.matchedLocation, role)) {
        return defaultRouteForRole(role);
      }
      return null;
    },
    routes: [
      GoRoute(
        path: '/barcode-test',
        builder: (_, __) => const BarcodeTestScreen(),
      ),
      GoRoute(
        path: '/student/card',
        builder: (_, __) => const TempPassCardScreen(),
      ),
      GoRoute(
        path: '/staff/issues/new',
        builder: (_, __) => const RaiseIssueScreen(),
      ),
      GoRoute(
        path: '/staff/sessions/:id',
        builder: (_, state) => ScannerScreen(
          sessionId: state.pathParameters['id'] ?? '',
          queue: queue,
        ),
      ),
      GoRoute(
        path: '/gate',
        builder: (_, __) => const GateResultCard(
          valid: false,
          reason: 'Ready to scan card or temporary pass',
        ),
      ),
    ],
  );
}
