import 'dart:convert';
import 'dart:math';
import 'package:dio/dio.dart';
import '../api/api_client.dart';
import 'offline_db.dart';

class PendingScan {
  PendingScan({
    required this.clientScanId,
    required this.sessionId,
    required this.payload,
    this.attempts = 0,
    DateTime? nextRetryAt,
  }) : nextRetryAt = nextRetryAt ?? DateTime.now().toUtc();

  final String clientScanId;
  final String sessionId;
  final Map<String, dynamic> payload;
  int attempts;
  DateTime nextRetryAt;
}

class SyncResult {
  const SyncResult({
    required this.syncedCount,
    required this.remainingCount,
    required this.submittedConflict,
  });

  final int syncedCount;
  final int remainingCount;
  final bool submittedConflict;
}

/// Drift-backed offline scan queue with exponential backoff and 24h roster expiry.
class OfflineScanQueue {
  OfflineScanQueue(this._client, {OfflineDatabase? db}) : _db = db;

  final ApiClient _client;
  final OfflineDatabase? _db;
  final List<PendingScan> _memoryQueue = [];
  final Map<String, DateTime> _rosterCachedAt = {};
  final Map<String, List<Map<String, dynamic>>> _rosters = {};

  int get unsyncedCount => _memoryQueue.length;

  Future<void> hydrateFromDb() async {
    final db = _db;
    if (db == null) return;
    await db.ensureTables();
    final rows = await db
        .customSelect('SELECT * FROM pending_scans')
        .get();
    _memoryQueue
      ..clear()
      ..addAll(rows.map((r) => PendingScan(
            clientScanId: r.read<String>('client_scan_id'),
            sessionId: r.read<String>('session_id'),
            payload: jsonDecode(r.read<String>('payload_json')) as Map<String, dynamic>,
            attempts: r.read<int>('attempts'),
            nextRetryAt: DateTime.parse(r.read<String>('next_retry_at')),
          )));

    final cutoff = DateTime.now().toUtc().subtract(const Duration(hours: 24));
    await db.customStatement(
      'DELETE FROM cached_rosters WHERE cached_at <= ?',
      [cutoff.toIso8601String()],
    );
    final rosterRows = await db
        .customSelect('SELECT * FROM cached_rosters')
        .get();
    _rosters.clear();
    _rosterCachedAt.clear();
    for (final r in rosterRows) {
      final sid = r.read<String>('session_id');
      final decoded = (jsonDecode(r.read<String>('roster_json')) as List<dynamic>)
          .cast<Map<String, dynamic>>();
      _rosters[sid] = decoded;
      _rosterCachedAt[sid] = DateTime.parse(r.read<String>('cached_at'));
    }
  }

  Future<void> cacheRoster(
    String sessionId,
    List<Map<String, dynamic>> roster,
  ) async {
    final now = DateTime.now().toUtc();
    _rosters[sessionId] = roster;
    _rosterCachedAt[sessionId] = now;
    final db = _db;
    if (db != null) {
      await db.ensureTables();
      await db.customStatement(
        'INSERT OR REPLACE INTO cached_rosters (session_id, roster_json, cached_at) VALUES (?, ?, ?)',
        [sessionId, jsonEncode(roster), now.toIso8601String()],
      );
    }
  }

  List<Map<String, dynamic>>? getCachedRoster(String sessionId) {
    final cachedAt = _rosterCachedAt[sessionId];
    if (cachedAt == null) return null;
    if (DateTime.now().toUtc().difference(cachedAt).inHours >= 24) {
      _rosters.remove(sessionId);
      _rosterCachedAt.remove(sessionId);
      return null;
    }
    return _rosters[sessionId];
  }

  Future<void> enqueue(PendingScan scan) async {
    if (_memoryQueue.any((s) => s.clientScanId == scan.clientScanId)) return;
    _memoryQueue.add(scan);
    final db = _db;
    if (db != null) {
      await db.ensureTables();
      await db.customStatement(
        'INSERT OR IGNORE INTO pending_scans (client_scan_id, session_id, payload_json, attempts, next_retry_at) VALUES (?, ?, ?, ?, ?)',
        [
          scan.clientScanId,
          scan.sessionId,
          jsonEncode(scan.payload),
          scan.attempts,
          scan.nextRetryAt.toIso8601String(),
        ],
      );
    }
  }

  Future<void> purgeAllOnLogout() async {
    _memoryQueue.clear();
    _rosters.clear();
    _rosterCachedAt.clear();
    final db = _db;
    if (db != null) {
      await db.ensureTables();
      await db.customStatement('DELETE FROM pending_scans');
      await db.customStatement('DELETE FROM cached_rosters');
    }
  }

  Future<SyncResult> syncSession(String sessionId, {bool force = false}) async {
    final now = DateTime.now().toUtc();
    final batch = _memoryQueue
        .where((s) =>
            s.sessionId == sessionId && (force || !s.nextRetryAt.isAfter(now)))
        .toList();
    if (batch.isEmpty) {
      return SyncResult(
        syncedCount: 0,
        remainingCount: _memoryQueue.length,
        submittedConflict: false,
      );
    }

    try {
      await _client.dio.post<Map<String, dynamic>>(
        '/sessions/$sessionId/scans',
        data: {'scans': batch.map((s) => s.payload).toList()},
      );
      _memoryQueue
          .removeWhere((s) => batch.any((b) => b.clientScanId == s.clientScanId));
      _rosters.remove(sessionId);
      _rosterCachedAt.remove(sessionId);

      final db = _db;
      if (db != null) {
        for (final item in batch) {
          await db.customStatement(
            'DELETE FROM pending_scans WHERE client_scan_id = ?',
            [item.clientScanId],
          );
        }
        await db.customStatement(
          'DELETE FROM cached_rosters WHERE session_id = ?',
          [sessionId],
        );
      }

      return SyncResult(
        syncedCount: batch.length,
        remainingCount: _memoryQueue.length,
        submittedConflict: false,
      );
    } on DioException catch (err) {
      if (err.response?.statusCode == 409) {
        return SyncResult(
          syncedCount: 0,
          remainingCount: _memoryQueue.length,
          submittedConflict: true,
        );
      }
      for (final item in batch) {
        item.attempts += 1;
        final delaySec = min(300, pow(2, item.attempts).toInt() * 5);
        item.nextRetryAt = now.add(Duration(seconds: delaySec));
        final db = _db;
        if (db != null) {
          await db.customStatement(
            'UPDATE pending_scans SET attempts = ?, next_retry_at = ? WHERE client_scan_id = ?',
            [item.attempts, item.nextRetryAt.toIso8601String(), item.clientScanId],
          );
        }
      }
      return SyncResult(
        syncedCount: 0,
        remainingCount: _memoryQueue.length,
        submittedConflict: false,
      );
    }
  }
}
