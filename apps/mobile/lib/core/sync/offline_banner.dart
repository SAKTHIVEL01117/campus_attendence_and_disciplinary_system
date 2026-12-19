import 'package:material_ui/material_ui.dart';
import '../theme/app_theme.dart';

class OfflineBanner extends StatelessWidget {
  const OfflineBanner({super.key, required this.unsyncedCount});

  final int unsyncedCount;

  @override
  Widget build(BuildContext context) {
    final statusColors = Theme.of(context).extension<StatusColors>()!;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: statusColors.warning.bg,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        children: [
          Icon(Icons.wifi_off, size: 18, color: statusColors.warning.fg),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'Offline mode · $unsyncedCount unsynced',
              style: TextStyle(
                color: statusColors.warning.fg,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
