import 'package:workmanager/workmanager.dart';
import '../api/api_client.dart';
import '../auth/token_storage.dart';
import 'offline_db.dart';
import 'offline_queue.dart';

const String kSyncScansTask = 'campus.syncPendingScans';

@pragma('vm:entry-point')
void callbackDispatcher() {
  Workmanager().executeTask((task, inputData) async {
    if (task == kSyncScansTask) {
      final sessionId = inputData?['sessionId'] as String?;
      if (sessionId == null || sessionId.isEmpty) return true;
      final db = OfflineDatabase.open();
      try {
        final queue = OfflineScanQueue(ApiClient(TokenStorage()), db: db);
        await queue.hydrateFromDb();
        final res = await queue.syncSession(sessionId);
        return !res.submittedConflict && res.remainingCount == 0;
      } finally {
        await db.close();
      }
    }
    return true;
  });
}

Future<void> scheduleBackgroundScanSync(String sessionId) async {
  await Workmanager().initialize(callbackDispatcher);
  await Workmanager().registerOneOffTask(
    'sync-$sessionId',
    kSyncScansTask,
    inputData: {'sessionId': sessionId},
    constraints: Constraints(networkType: NetworkType.connected),
  );
}
