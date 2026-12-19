import 'dart:io';
import 'package:drift/drift.dart';
import 'package:drift/native.dart';

class PendingScans extends Table {
  TextColumn get clientScanId => text()();
  TextColumn get sessionId => text()();
  TextColumn get payloadJson => text()();
  IntColumn get attempts => integer().withDefault(const Constant(0))();
  DateTimeColumn get nextRetryAt => dateTime()();

  @override
  Set<Column> get primaryKey => {clientScanId};
}

class CachedRosters extends Table {
  TextColumn get sessionId => text()();
  TextColumn get rosterJson => text()();
  DateTimeColumn get cachedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {sessionId};
}

/// Drift SQLite schema for offline attendance queue and 24-hour roster cache.
class OfflineDatabase extends GeneratedDatabase {
  OfflineDatabase(super.e);

  factory OfflineDatabase.open({File? file}) {
    final target =
        file ?? File('${Directory.systemTemp.path}/campus_offline.sqlite');
    return OfflineDatabase(NativeDatabase(target));
  }

  factory OfflineDatabase.inMemory() {
    return OfflineDatabase(NativeDatabase.memory());
  }

  @override
  int get schemaVersion => 1;

  @override
  Iterable<TableInfo<Table, dynamic>> get allTables => [];

  Future<void> ensureTables() async {
    await customStatement(
      'CREATE TABLE IF NOT EXISTS pending_scans ('
      'client_scan_id TEXT PRIMARY KEY, '
      'session_id TEXT NOT NULL, '
      'payload_json TEXT NOT NULL, '
      'attempts INTEGER NOT NULL DEFAULT 0, '
      'next_retry_at TEXT NOT NULL)',
    );
    await customStatement(
      'CREATE TABLE IF NOT EXISTS cached_rosters ('
      'session_id TEXT PRIMARY KEY, '
      'roster_json TEXT NOT NULL, '
      'cached_at TEXT NOT NULL)',
    );
  }
}
