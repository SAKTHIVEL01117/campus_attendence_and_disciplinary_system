import 'package:material_ui/material_ui.dart';
import '../../../core/theme/app_theme.dart';

class GateResultCard extends StatelessWidget {
  const GateResultCard({
    super.key,
    required this.valid,
    this.name,
    this.reason,
    this.validUntil,
  });

  final bool valid;
  final String? name;
  final String? reason;
  final String? validUntil;

  @override
  Widget build(BuildContext context) {
    final statusColors = Theme.of(context).extension<StatusColors>()!;
    final style = valid ? statusColors.success : statusColors.danger;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: style.bg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: style.fg),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(valid ? Icons.check : Icons.close, color: style.fg, size: 32),
              const SizedBox(width: 8),
              Text(
                valid ? 'Valid' : (reason ?? 'Blocked'),
                style: TextStyle(
                  fontSize: 32,
                  fontWeight: FontWeight.w700,
                  color: style.fg,
                ),
              ),
            ],
          ),
          if (name != null) ...[
            const SizedBox(height: 12),
            Text(name!, style: Theme.of(context).textTheme.titleLarge),
          ],
          if (validUntil != null) ...[
            const SizedBox(height: 4),
            Text('Valid until $validUntil'),
          ],
        ],
      ),
    );
  }
}
