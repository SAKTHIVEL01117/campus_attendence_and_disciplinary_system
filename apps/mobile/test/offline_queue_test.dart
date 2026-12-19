import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:campus_mobile/core/api/api_client.dart';
import 'package:campus_mobile/core/auth/token_storage.dart';
import 'package:campus_mobile/core/router/app_router.dart';
import 'package:campus_mobile/core/sync/offline_db.dart';
import 'package:campus_mobile/core/sync/offline_queue.dart';

class _FakeTokenStorage extends TokenStorage {
  @override
  Future<String?> readToken() async => 'test-token';
}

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
  test('isAppVersionSupported enforces MIN_APP_VERSION and strips build metadata', () async {
    expect(isAppVersionSupported('1.0.0', '1.0.0'), true);
    expect(isAppVersionSupported('1.0.9+12', '1.0.5'), true);
    expect(isAppVersionSupported('1.2.0', '1.1.5'), true);
    expect(isAppVersionSupported('0.9.9+1', '1.0.0'), false);
    expect(isAppVersionSupported('1.0.1', '1.1.0'), false);

    final offlineClient = ApiClient(_FakeTokenStorage());
    offlineClient.dio.httpClientAdapter = _FakeAdapter()..statusToReturn = 503;
    expect(await offlineClient.checkMinAppVersion('0.9.0'), true);
  });

  test('role guards allow only authorized routes', () {
    expect(defaultRouteForRole('student'), '/student/card');
    expect(defaultRouteForRole('security'), '/gate');
    expect(isRouteAllowedForRole('/student/card', 'student'), true);
    expect(isRouteAllowedForRole('/staff/sessions/s1', 'student'), false);
    expect(isRouteAllowedForRole('/staff/sessions/s1', 'staff'), true);
    expect(isRouteAllowedForRole('/gate', 'security'), true);
  });

  test('OfflineScanQueue deduplicates, syncs, and preserves 409 conflicts', () async {
    final client = ApiClient(_FakeTokenStorage());
    final adapter = _FakeAdapter();
    client.dio.httpClientAdapter = adapter;

    final queue = OfflineScanQueue(client);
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

    final synced = await queue.syncSession('sess-1', force: true);
    expect(synced.syncedCount, 1);
    expect(synced.remainingCount, 0);
    expect(synced.submittedConflict, false);

    final dup = await queue.syncSession('sess-1', force: true);
    expect(dup.syncedCount, 0);
    expect(adapter.requestsMade, 1);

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
  });

  test('OfflineDatabase persists scans across queue instances and clears on sync', () async {
    final db = OfflineDatabase.inMemory();
    try {
      final client = ApiClient(_FakeTokenStorage());
      final adapter = _FakeAdapter();
      client.dio.httpClientAdapter = adapter;

      final writerQueue = OfflineScanQueue(client, db: db);
      await writerQueue.enqueue(
        PendingScan(
          clientScanId: 'scan-db-1',
          sessionId: 'sess-db',
          payload: {'clientScanId': 'scan-db-1', 'barcode': 'BC-DB', 'method': 'barcode'},
        ),
      );
      await writerQueue.cacheRoster('sess-db', [
        {'id': 'stu-1', 'name': 'Test Student'},
      ]);

      final readerQueue = OfflineScanQueue(client, db: db);
      await readerQueue.hydrateFromDb();
      expect(readerQueue.unsyncedCount, 1);
      expect(readerQueue.getCachedRoster('sess-db')?.length, 1);

      final synced = await readerQueue.syncSession('sess-db', force: true);
      expect(synced.syncedCount, 1);
      expect(readerQueue.unsyncedCount, 0);

      final verifyEmpty = OfflineScanQueue(client, db: db);
      await verifyEmpty.hydrateFromDb();
      expect(verifyEmpty.unsyncedCount, 0);
      expect(verifyEmpty.getCachedRoster('sess-db'), isNull);
    } finally {
      await db.close();
    }
  });
}
