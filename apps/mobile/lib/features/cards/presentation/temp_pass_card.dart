import 'dart:async';
import 'package:material_ui/material_ui.dart';
import '../../../core/api/api_client.dart';
import '../../../core/theme/app_theme.dart';

class TempPassCardScreen extends StatefulWidget {
  const TempPassCardScreen({super.key, this.apiClient});

  final ApiClient? apiClient;

  @override
  State<TempPassCardScreen> createState() => _TempPassCardScreenState();
}

class _TempPassCardScreenState extends State<TempPassCardScreen> {
  int _secondsLeft = 60;
  String? _token;
  String? _error;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _refreshPass();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (_secondsLeft <= 1) {
        _refreshPass();
      } else {
        setState(() => _secondsLeft -= 1);
      }
    });
  }

  Future<void> _refreshPass() async {
    final client = widget.apiClient;
    if (client == null) {
      if (mounted) setState(() => _secondsLeft = 60);
      return;
    }
    try {
      final res = await client.dio.post<Map<String, dynamic>>('/passes');
      final data = res.data?['data'] as Map<String, dynamic>?;
      if (!mounted) return;
      setState(() {
        _token = data?['token'] as String?;
        _secondsLeft = (data?['ttlSeconds'] as int?) ?? 60;
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Temporary pass unavailable';
        _secondsLeft = 60;
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final statusColors = Theme.of(context).extension<StatusColors>()!;

    return Scaffold(
      appBar: AppBar(title: const Text('Temporary pass')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: statusColors.info.bg,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    'Refreshes in ${_secondsLeft}s',
                    style: TextStyle(color: statusColors.info.fg),
                  ),
                ),
                const SizedBox(height: 16),
                if (_error != null)
                  Text(_error!, style: TextStyle(color: statusColors.danger.fg))
                else if (_token != null)
                  SelectableText(
                    _token!,
                    style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                  ),
                const SizedBox(height: 12),
                const Text('Show at the gate or to staff. Screenshots expire.'),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
