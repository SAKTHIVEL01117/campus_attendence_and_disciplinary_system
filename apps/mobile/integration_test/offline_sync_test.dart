import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:campus_mobile/core/api/api_client.dart';
import 'package:campus_mobile/core/auth/token_storage.dart';
import 'package:campus_mobile/core/sync/offline_queue.dart';

class _FakeAdapter implements HttpClientAdapter {
  int statusToReturn = 200;
  int requestsMade = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requestsMade += 1;
    return ResponseBody.fromString(
      jsonEncode({'data': {'results': []}}),
      statusToReturn,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'offline scan -> reconnect -> sync -> duplicate no-op -> submitted-session 409 conflict',
    (tester) async {
      final client = ApiClient(TokenStorage());
      final adapter = _FakeAdapter();
      client.dio.httpClientAdapter = adapter;

      final queue = OfflineScanQueue(client);

      // 1. Offline enqueue + duplicate clientScanId ignored
      await queue.enqueue(
        PendingScan(
          clientScanId: 'scan-001',
          sessionId: 'sess-1',
          payload: {'clientScanId': 'scan-001', 'barcode': 'BC-1', 'method': 'barcode'},
        ),
      );
      await queue.enqueue(
        PendingScan(
          clientScanId: 'scan-001',
          sessionId: 'sess-1',
          payload: {'clientScanId': 'scan-001', 'barcode': 'BC-1', 'method': 'barcode'},
        ),
      );
      expect(queue.unsyncedCount, 1);

      // 2. Reconnect & sync
      final synced = await queue.syncSession('sess-1', force: true);
      expect(synced.syncedCount, 1);
      expect(synced.remainingCount, 0);
      expect(synced.submittedConflict, false);

      // 3. Duplicate sync is a no-op
      final dup = await queue.syncSession('sess-1', force: true);
      expect(dup.syncedCount, 0);
      expect(adapter.requestsMade, 1);

      // 4. Submitted-session 409 surfaces conflict without dropping queue
      adapter.statusToReturn = 409;
      await queue.enqueue(
        PendingScan(
          clientScanId: 'scan-002',
          sessionId: 'sess-1',
          payload: {'clientScanId': 'scan-002', 'barcode': 'BC-2', 'method': 'barcode'},
        ),
      );
      final conflict = await queue.syncSession('sess-1', force: true);
      expect(conflict.submittedConflict, true);
      expect(conflict.remainingCount, 1);
    },
  );
}
