import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../../../core/sync/offline_banner.dart';
import '../../../core/sync/offline_queue.dart';
import '../../../core/sync/sync_worker.dart';

class ScannerScreen extends StatefulWidget {
  const ScannerScreen({super.key, required this.sessionId, this.queue});

  final String sessionId;
  final OfflineScanQueue? queue;

  @override
  State<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends State<ScannerScreen> {
  final _manualCtrl = TextEditingController();
  String? _lastScan;
  String? _conflictError;
  int _unsyncedCount = 0;

  @override
  void initState() {
    super.initState();
    _syncNow();
  }

  @override
  void dispose() {
    _manualCtrl.dispose();
    super.dispose();
  }

  Future<void> _syncNow({bool force = false}) async {
    final q = widget.queue;
    if (q == null) return;
    await q.hydrateFromDb();
    final res = await q.syncSession(widget.sessionId, force: force);
    if (!mounted) return;
    setState(() {
      _unsyncedCount = res.remainingCount;
      _conflictError = res.submittedConflict
          ? 'This session was already submitted. Local scans were not overwritten.'
          : null;
    });
  }

  Future<void> _recordCode(String code) async {
    final scanId = '${DateTime.now().microsecondsSinceEpoch}-$code';
    final q = widget.queue;
    if (q != null) {
      await q.enqueue(
        PendingScan(
          clientScanId: scanId,
          sessionId: widget.sessionId,
          payload: {
            'clientScanId': scanId,
            'barcode': code,
            'method': code.contains('.') ? 'temp_pass' : 'barcode',
            'scannedAt': DateTime.now().toUtc().toIso8601String(),
          },
        ),
      );
      await scheduleBackgroundScanSync(widget.sessionId);
      await _syncNow();
    } else {
      setState(() => _unsyncedCount += 1);
    }
    if (!mounted) return;
    setState(() => _lastScan = code);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Scan attendance')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_unsyncedCount > 0) ...[
              OfflineBanner(unsyncedCount: _unsyncedCount),
              const SizedBox(height: 12),
            ],
            if (_conflictError != null) ...[
              Text(_conflictError!, style: const TextStyle(color: Colors.red)),
              const SizedBox(height: 12),
            ],
            SizedBox(
              height: 220,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: MobileScanner(
                  onDetect: (capture) {
                    final value = capture.barcodes.firstOrNull?.rawValue;
                    if (value != null && value.isNotEmpty) {
                      _recordCode(value);
                    }
                  },
                ),
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _manualCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Enter barcode or pass',
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: () {
                    final v = _manualCtrl.text.trim();
                    if (v.isNotEmpty) {
                      _recordCode(v);
                      _manualCtrl.clear();
                    }
                  },
                  child: const Text('Scan'),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (_lastScan != null) Text('Last scanned: $_lastScan'),
          ],
        ),
      ),
    );
  }
}
