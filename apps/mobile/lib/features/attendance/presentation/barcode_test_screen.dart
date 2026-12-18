import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../../../core/theme/app_theme.dart';

class BarcodeTestScreen extends StatefulWidget {
  const BarcodeTestScreen({super.key});

  @override
  State<BarcodeTestScreen> createState() => _BarcodeTestScreenState();
}

class _BarcodeTestScreenState extends State<BarcodeTestScreen> {
  String? _lastValue;
  String? _lastFormat;

  @override
  Widget build(BuildContext context) {
    final statusColors = Theme.of(context).extension<StatusColors>()!;

    return Scaffold(
      appBar: AppBar(title: const Text('Phase 0 Barcode Test')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: MobileScanner(
                  onDetect: (capture) {
                    final barcode = capture.barcodes.firstOrNull;
                    if (barcode?.rawValue != null) {
                      setState(() {
                        _lastValue = barcode!.rawValue;
                        _lastFormat = barcode.format.name;
                      });
                    }
                  },
                ),
              ),
            ),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: _lastValue == null
                    ? const Text('Point the camera at a student ID card barcode.')
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 4),
                            decoration: BoxDecoration(
                              color: statusColors.success.bg,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              'Scanned ($_lastFormat)',
                              style: TextStyle(
                                color: statusColors.success.fg,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            _lastValue!,
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ],
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
